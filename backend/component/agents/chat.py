"""
RAG Agent 实现
使用 LangChain StateGraph 构建支持多轮对话和流式输出的 RAG Agent
"""
from typing import TypedDict, List, Dict, Optional, Annotated, Literal
from langchain_core.messages import BaseMessage, HumanMessage, AIMessage
from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder
from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages
from langgraph.checkpoint.memory import MemorySaver
import re
import asyncio
import uuid

from utils.llm import chat_llm, reasoning_llm
from component.tools.rag import RAG


class StreamOutputHandler:
    """
    流式输出处理器
    负责从队列中接收 chunk 并返回给前端，与链的执行逻辑解耦
    这是一个独立的进程/组件，负责处理所有流式输出的格式化和发送
    """
    
    def __init__(self):
        self.reasoning_sent = False  # 标记是否已开始发送思考内容
        self.has_started_answer = False  # 标记是否已开始发送最终答案
        self.llm_reasoning_content = ""  # 累积的 LLM 思考内容
        self.output_queue: asyncio.Queue = asyncio.Queue()  # 输出队列，用于接收来自 Node 的内容
        self._closed = False  # 标记队列是否已关闭
    
    def yield_reasoning(self, content: str) -> Dict[str, str]:
        """
        生成思考内容输出
        
        Args:
            content: 思考内容
            
        Returns:
            格式化的输出字典
        """
        return {
            "type": "reasoning",
            "content": content
        }
    
    def yield_chunk(self, content: str) -> Dict[str, str]:
        """
        生成内容块输出
        
        Args:
            content: 内容块
            
        Returns:
            格式化的输出字典
        """
        return {
            "type": "chunk",
            "content": content
        }
    
    def yield_done(self, sources: List[Dict], thread_id: Optional[str] = None) -> Dict:
        """
        生成完成标记输出
        
        Args:
            sources: 来源文档列表
            thread_id: 对话线程ID（可选）
            
        Returns:
            格式化的输出字典
        """
        result = {
            "type": "done",
            "sources": sources
        }
        if thread_id:
            result["thread_id"] = thread_id
        return result
    
    def yield_error(self, error: str) -> Dict[str, str]:
        """
        生成错误输出
        
        Args:
            error: 错误信息
            
        Returns:
            格式化的输出字典
        """
        return {
            "type": "error",
            "content": error
        }
    
    def process_llm_chunk(self, chunk) -> List[Dict[str, str]]:
        """
        处理 LLM 流式输出的 chunk，提取思考内容和最终答案
        
        Args:
            chunk: LLM 返回的 chunk
            
        Returns:
            输出列表，可能包含思考内容和/或内容块
        """
        outputs = []
        
        # 获取 content（可能为空字符串）
        content = ""
        if hasattr(chunk, 'content'):
            content = chunk.content or ""
        
        is_reasoning = False
        reasoning_chunk = ""
        
        # 检查 response_metadata 中是否有思考内容
        if hasattr(chunk, 'response_metadata'):
            metadata = chunk.response_metadata
            if 'reasoning_content' in metadata:
                reasoning_chunk += str(metadata['reasoning_content'])
                is_reasoning = True
        
        # 检查 additional_kwargs 中是否有思考内容
        if hasattr(chunk, 'additional_kwargs'):
            additional = chunk.additional_kwargs
            # 检查 reasoning_content（DeepSeek 等模型使用）
            if 'reasoning_content' in additional:
                reasoning_chunk += str(additional['reasoning_content'])
                is_reasoning = True
            # 检查 reasoning（其他模型可能使用）
            if 'reasoning' in additional:
                reasoning_chunk += str(additional['reasoning'])
                is_reasoning = True
            # 检查 thinking（其他模型可能使用）
            if 'thinking' in additional:
                reasoning_chunk += str(additional['thinking'])
                is_reasoning = True
        
        # 检查内容中是否包含思考标记（只有在 content 不为空时）
        if content:
            if '<think>' in content or '<reasoning>' in content:
                think_matches = re.findall(r'<think>(.*?)</think>', content, re.DOTALL)
                reasoning_matches = re.findall(r'<reasoning>(.*?)</reasoning>', content, re.DOTALL)
                
                if think_matches:
                    for think_content in think_matches:
                        reasoning_chunk += think_content
                    content = re.sub(r'<think>.*?</think>', '', content, flags=re.DOTALL)
                    is_reasoning = True
                
                if reasoning_matches:
                    for reasoning_text in reasoning_matches:
                        reasoning_chunk += reasoning_text
                    content = re.sub(r'<reasoning>.*?</reasoning>', '', content, flags=re.DOTALL)
                    is_reasoning = True
        
        # 检查消息类型
        if hasattr(chunk, 'type'):
            if chunk.type == 'reasoning' or chunk.type == 'thinking':
                reasoning_chunk += content
                is_reasoning = True
        
        # 流式发送思考内容
        if reasoning_chunk:
            self.llm_reasoning_content += reasoning_chunk
            # 如果是第一次发送思考内容，添加标题
            if not self.reasoning_sent:
                self.reasoning_sent = True
            # 流式发送思考内容
            outputs.append(self.yield_reasoning(reasoning_chunk))
        
        # 流式发送最终答案（只有在不是思考内容时，且 content 不为空）
        if not is_reasoning and content.strip():
            # 如果还没有开始发送答案，且之前有思考内容，先发送思考内容的结束标记
            if not self.has_started_answer and self.reasoning_sent:
                outputs.append(self.yield_reasoning("\n\n"))
                self.has_started_answer = True
            elif not self.has_started_answer:
                self.has_started_answer = True
            
            # 流式发送最终答案
            outputs.append(self.yield_chunk(content))
        
        return outputs
    
    def put_chunk(self, chunk: Dict):
        """
        将内容放入队列（由 Node 调用）
        
        Args:
            chunk: 要发送的内容块，格式为 {"type": "...", "content": "..."} 等
        """
        if not self._closed:
            self.output_queue.put_nowait(chunk)
    
    def close(self):
        """关闭队列，表示不再有新的内容"""
        self._closed = True
        # 放入一个特殊标记表示结束
        try:
            self.output_queue.put_nowait(None)
        except:
            pass
    
    async def stream_output(self):
        """
        从队列中取出内容并 yield（负责返回给前端）
        这是一个异步生成器，应该在一个独立的任务中运行
        
        Yields:
            格式化的输出字典
        """
        while True:
            try:
                # 从队列中获取内容，设置超时以避免无限等待
                chunk = await asyncio.wait_for(self.output_queue.get(), timeout=0.1)
                
                # None 表示队列已关闭且没有更多内容
                if chunk is None:
                    break
                
                yield chunk
            except asyncio.TimeoutError:
                # 超时，检查是否已关闭
                if self._closed and self.output_queue.empty():
                    break
                continue
            except Exception as e:
                # 发生错误，发送错误信息
                yield self.yield_error(str(e))
                break


class RAGState(TypedDict):
    """RAG Agent 的状态定义"""
    messages: Annotated[List[BaseMessage], add_messages]  # 对话历史
    question: str  # 当前问题（可能经过重写）
    retrieved_docs: List[Document]  # 检索到的文档
    sources: List[Dict]  # 来源文档信息（去重后的文件列表）
    need_more_data: bool  # 是否需要更多数据
    document_filter: Optional[List[str]]  # 文档过滤列表（文档名列表）
    use_full_document: Optional[bool]  # 是否使用完整文档（two-step retrieval），None 表示由系统自动判断


class ChatAgent:
    """RAG Chat Agent，支持多轮对话和流式输出"""
    
    def __init__(self, rag: RAG):
        self.rag = rag
        self.checkpointer = MemorySaver()  # 创建 checkpoint 存储
        self.graph = self._build_graph()
        self.output_handler: Optional[StreamOutputHandler] = None  # 在 astream 中创建
    
    def _build_graph(self) -> StateGraph:
        """构建 StateGraph"""
        workflow = StateGraph(RAGState)
        
        # 添加节点
        workflow.add_node("rewrite", self._rewrite_node)
        workflow.add_node("judge_need_full_doc", self._judge_need_full_document_node)  # 判断是否需要完整文档
        workflow.add_node("retrieve", self._retrieve_node)
        workflow.add_node("judge", self._judge_node)
        workflow.add_node("expand_retrieve", self._expand_retrieve_node)
        # generate 节点在流式执行时会被拦截，直接在 execute_graph 中处理流式输出
        workflow.add_node("generate", self._generate_node)
        
        # 设置入口点
        workflow.set_entry_point("rewrite")
        
        # 添加边
        workflow.add_edge("rewrite", "judge_need_full_doc")  # 重写后判断是否需要完整文档
        workflow.add_edge("judge_need_full_doc", "retrieve")  # 判断后执行检索
        workflow.add_edge("retrieve", "judge")
        workflow.add_conditional_edges(
            "judge",
            self._should_expand_retrieve,
            {
                "expand": "expand_retrieve",
                "generate": "generate"
            }
        )
        workflow.add_edge("expand_retrieve", "generate")
        workflow.add_edge("generate", END)
        
        # 编译时添加 checkpointer
        return workflow.compile(checkpointer=self.checkpointer)
    
    def _rewrite_node(self, state: RAGState) -> RAGState:
        """查询重写节点：基于对话历史重写当前问题"""
        messages = state["messages"]
        current_question = state["question"]
        
        # 如果有历史对话，使用LLM重写问题
        if len(messages) > 1:
            rewrite_prompt = ChatPromptTemplate.from_messages([
                ("system", """你是一个查询重写助手。根据对话历史，将用户的问题重写为更完整、独立的问题，使其能够更好地进行向量检索。

对话历史：
{history}

当前问题：{question}

请重写问题，使其更完整和独立，便于检索相关文档。只返回重写后的问题，不要添加其他内容。"""),
                ("human", "请重写问题")
            ])
            
            # 构建历史消息文本
            history_text = "\n".join([
                f"{'用户' if isinstance(msg, HumanMessage) else '助手'}: {msg.content}"
                for msg in messages[:-1]  # 排除最后一条（当前问题）
            ])
            
            chain = rewrite_prompt | chat_llm
            response = chain.invoke({
                "history": history_text,
                "question": current_question
            })
            rewritten_question = response.content.strip()
        else:
            # 第一轮对话，不需要重写
            rewritten_question = current_question
            
        
        return {
            **state,
            "question": rewritten_question,
        }
    
    async def _judge_need_full_document_node(self, state: RAGState) -> RAGState:
        """
        判断是否需要完整文档节点
        使用 LLM 根据问题类型自动判断是否需要完整文档
        """
        question = state["question"]
        
        # 使用 LLM 自动判断
        judge_prompt = ChatPromptTemplate.from_messages([
            ("system", """你是一个任务类型判断助手。根据用户的问题，判断是否需要完整文档内容来回答。

以下任务类型通常需要完整文档：
- 生成文档大纲、目录
- 生成文档摘要
- 文档整体分析、对比
- 需要理解文档完整结构的任务
- 需要跨章节综合信息的任务

以下任务类型通常只需要文档片段：
- 简单问答（如"什么是X？"）
- 查找特定信息
- 数据提取
- 只需要局部上下文的问题

用户问题：{question}

请判断是否需要完整文档。只回答"是"或"否"，表示是否需要完整文档。"""),
            ("human", "是否需要完整文档？")
        ])
        
        chain = judge_prompt | chat_llm
        
        response_text = ""
        if self.output_handler is not None:
            # 流式处理，但判断过程通常很快，可以同步等待
            async for chunk in chain.astream({"question": question}):
                if hasattr(chunk, 'content'):
                    response_text += chunk.content or ""
        else:
            # 非流式执行
            response = chain.invoke({"question": question})
            response_text = response.content
        
        response_text = response_text.strip().lower()
        
        # 解析 LLM 响应
        # 如果包含"是"、"需要"、"yes"等关键词，则判断为需要完整文档
        need_full_doc = (
            "是" in response_text or 
            "需要" in response_text or 
            "yes" in response_text or
            "true" in response_text
        ) and "否" not in response_text and "不需要" not in response_text
        
        print(f"自动判断是否需要完整文档: {need_full_doc} (问题: {question[:50]}...)")
        
        return {
            **state,
            "use_full_document": need_full_doc,
        }
    
    def _retrieve_node(self, state: RAGState) -> RAGState:
        """初始检索节点：从向量数据库检索相关文档（支持 two-step retrieval）"""
        question = state["question"]
        document_filter = state.get("document_filter")
        use_full_document = state.get("use_full_document", False)
        
        # 构建过滤条件
        filter_dict = None
        if document_filter and len(document_filter) > 0:
            # Chroma 支持 $in 操作符来匹配多个值
            # 如果只有一个文档，使用简单的相等匹配
            if len(document_filter) == 1:
                filter_dict = {"file_name": document_filter[0]}
            else:
                # 多个文档使用 $in 操作符
                filter_dict = {"file_name": {"$in": document_filter}}
        
        # 使用 two-step retrieval 或传统检索
        if use_full_document:
            # Two-step retrieval: 先检索 chunks，再加载完整文档
            docs = self.rag.two_step_retrieve(
                query=question,
                k=5,
                filter=filter_dict,
                use_full_document=True
            )
        else:
            # 传统检索：只返回 chunks
            retriever = self.rag.retriever(k=5, filter=filter_dict)
            docs = retriever.invoke(question)
            
            # 如果使用了过滤，但 Chroma 不支持 $in，则在后端再次过滤
            if document_filter and len(document_filter) > 0:
                filtered_docs = [
                    doc for doc in docs 
                    if doc.metadata.get("file_name") in document_filter
                ]
                docs = filtered_docs
        
        return {
            **state,
            "retrieved_docs": docs,
        }
    
    async def _judge_node(self, state: RAGState) -> RAGState:
        """判断节点：使用LLM判断是否需要更多数据"""
        question = state["question"]
        docs = state["retrieved_docs"]
        
        # 构建文档内容摘要
        doc_texts = "\n\n".join([
            f"文档 {i+1}:\n{doc.page_content[:500]}..." 
            for i, doc in enumerate(docs[:3])  # 只取前3个文档用于判断
        ])
        
        judge_prompt = ChatPromptTemplate.from_messages([
            ("system", """你是一个信息充分性判断助手。根据检索到的文档和用户问题，判断已有信息是否足够回答问题。

用户问题：{question}

检索到的文档：
{docs}

请判断：
1. 检索到的文档是否包含足够的信息来回答用户的问题？
2. 是否需要检索更多相关文档？

只回答"是"或"否"，表示是否需要更多数据。"""),
            ("human", "是否需要检索更多文档？")
        ])
        
        chain = judge_prompt | reasoning_llm
        
        response_text = ""
        if self.output_handler is not None:
            async for chunk in chain.astream({
                "question": question,
                "docs": doc_texts
            }):
                outputs = self.output_handler.process_llm_chunk(chunk)
                for output in outputs:
                    if output.get("type") == "reasoning":
                        self.output_handler.put_chunk(output)
                    elif output.get("type") == "chunk":
                        response_text += output.get("content", "")

            # 如果流式处理完成，但还有未发送的思考内容，现在发送
            if self.output_handler.reasoning_sent and not self.output_handler.has_started_answer and self.output_handler.llm_reasoning_content:
                self.output_handler.put_chunk(self.output_handler.yield_reasoning("\n\n"))
                
        
        response_text = response_text.strip().lower()
        print(f"judge_node response_text: {response_text}")
        # 解析LLM响应，判断是否需要更多数据
        need_more = "否" not in response_text and ("是" in response_text or "需要" in response_text or "yes" in response_text)
        
        return {
            **state,
            "need_more_data": need_more,
        }
    
    def _should_expand_retrieve(self, state: RAGState) -> Literal["expand", "generate"]:
        """条件边函数：判断是否需要扩展检索"""
        if state["need_more_data"]:
            return "expand"
        return "generate"
    
    def _expand_retrieve_node(self, state: RAGState) -> RAGState:
        """扩展检索节点：如果需要更多数据，增加k值再次检索（支持 two-step retrieval）"""
        question = state["question"]
        existing_docs = state["retrieved_docs"]
        document_filter = state.get("document_filter")
        use_full_document = state.get("use_full_document", False)
        
        # 构建过滤条件
        filter_dict = None
        if document_filter and len(document_filter) > 0:
            if len(document_filter) == 1:
                filter_dict = {"file_name": document_filter[0]}
            else:
                filter_dict = {"file_name": {"$in": document_filter}}
        
        # 使用 two-step retrieval 或传统检索
        if use_full_document:
            # Two-step retrieval: 增加 k 值，检索更多 chunks 后加载完整文档
            new_docs = self.rag.two_step_retrieve(
                query=question,
                k=10,
                filter=filter_dict,
                use_full_document=True
            )
        else:
            # 传统检索：增加k值到10，再次检索
            retriever = self.rag.retriever(k=10, filter=filter_dict)
            new_docs = retriever.invoke(question)
            
            # 如果使用了过滤，但 Chroma 不支持 $in，则在后端再次过滤
            if document_filter and len(document_filter) > 0:
                filtered_docs = [
                    doc for doc in new_docs 
                    if doc.metadata.get("file_name") in document_filter
                ]
                new_docs = filtered_docs
        
        # 合并结果，去重（基于文档内容或文件名）
        if use_full_document:
            # 对于完整文档，基于文件名去重
            seen_file_names = {doc.metadata.get("file_name") for doc in existing_docs}
            for doc in new_docs:
                file_name = doc.metadata.get("file_name")
                if file_name and file_name not in seen_file_names:
                    existing_docs.append(doc)
                    seen_file_names.add(file_name)
        else:
            # 对于 chunks，基于内容去重
            seen_contents = {doc.page_content[:100] for doc in existing_docs}
            for doc in new_docs:
                if doc.page_content[:100] not in seen_contents:
                    existing_docs.append(doc)
                    seen_contents.add(doc.page_content[:100])
        
        return {
            **state,
            "retrieved_docs": existing_docs,
        }
    
    async def _generate_node(self, state: RAGState) -> RAGState:
        """
        生成节点：基于检索到的文档生成回答（流式）
        将 LLM 的流式输出传递给 output_handler
        """
        messages = state["messages"]
        docs = state["retrieved_docs"]
        use_full_document = state.get("use_full_document", False)  # 如果为 None，则默认为 False（但通常不会为 None，因为已经在 judge_need_full_doc 节点中处理）
        
        # 使用公共方法构建上下文和提示词
        context = self._build_generate_context(docs, use_full_document=use_full_document)
        prompt = self._build_generate_prompt()
        
        # 创建流式链（使用思考模型）
        chain = prompt | reasoning_llm
        
        # 如果有 output_handler，使用流式输出
        if self.output_handler is not None:
            full_response_content = ""
            
            # 流式调用 LLM，将每个 chunk 传递给 output_handler
            async for chunk in chain.astream({
                "context": context,
                "messages": messages
            }):
                # 使用 output_handler 处理 chunk，将结果放入队列
                outputs = self.output_handler.process_llm_chunk(chunk)
                for output in outputs:
                    self.output_handler.put_chunk(output)
                    # 累积完整响应内容（只累积最终答案，不包括思考内容）
                    if output.get("type") == "chunk":
                        full_response_content += output.get("content", "")
            
            # 如果流式处理完成，但还有未发送的思考内容，现在发送
            if self.output_handler.reasoning_sent and not self.output_handler.has_started_answer and self.output_handler.llm_reasoning_content:
                self.output_handler.put_chunk(self.output_handler.yield_reasoning("\n\n"))
            
            # 添加助手回复到消息历史（使用累积的完整内容）
            ai_message = AIMessage(content=full_response_content)
            
            return {
                **state,
                "messages": messages + [ai_message],
            }
        else:
            # 非流式执行：调用LLM生成回答（非流式）
            response = chain.invoke({
                "context": context,
                "messages": messages
            })
            
            # 添加助手回复到消息历史
            ai_message = AIMessage(content=response.content)
            
            return {
                **state,
                "messages": messages + [ai_message],
            }
    
    def _build_generate_context(self, docs: List[Document], use_full_document: bool = False) -> str:
        """
        构建生成回答的上下文
        
        Args:
            docs: 文档列表
            use_full_document: 是否使用完整文档
        """
        if use_full_document:
            # 使用完整文档时，按文档组织内容
            return "\n\n".join([
                f"=== 文档 {i+1}：{doc.metadata.get('file_name', '未知文档')} ===\n{doc.page_content}"
                for i, doc in enumerate(docs)
            ])
        else:
            # 使用 chunks 时，按片段组织内容
            return "\n\n".join([
                f"文档片段 {i+1}（来源：{doc.metadata.get('file_name', '未知')}）:\n{doc.page_content}"
                for i, doc in enumerate(docs)
            ])
    
    def _build_generate_prompt(self) -> ChatPromptTemplate:
        """构建生成回答的提示词模板"""
        return ChatPromptTemplate.from_messages([
            ("system", """你是一个智能助手，基于提供的文档内容回答用户的问题。

文档内容：
{context}

请根据以上文档内容回答用户的问题。如果文档中没有相关信息，请诚实说明。"""),
            MessagesPlaceholder(variable_name="messages"),
        ])
    
    def _extract_sources(self, docs: List[Document]) -> List[Dict]:
        """从文档中提取来源信息"""
        sources_map = {}
        for doc in docs:
            file_name = doc.metadata.get("file_name", "未知文档")
            if file_name not in sources_map:
                sources_map[file_name] = {
                    "id": file_name,
                    "name": file_name
                }
        return list(sources_map.values())
    
    async def astream(self, question: str, history: Optional[List[Dict]] = None, thread_id: Optional[str] = None, config: Optional[Dict] = None):
        """
        流式执行 Agent
        使用两个进程：
        1. StreamOutputHandler: 从队列中取出内容并返回给前端
        2. 链式调用: Node 负责给 StreamOutputHandler 传递内容
        
        Args:
            question: 用户问题
            history: 历史对话记录，格式为 [{"role": "user"/"assistant", "content": "..."}]
            thread_id: 对话线程ID，用于 checkpoint 恢复。如果不提供，将自动生成
            config: 额外的配置参数，会合并到 checkpoint config 中
        
        Yields:
            生成器，产生流式输出
            - {"type": "reasoning", "content": "..."} - 思考内容
            - {"type": "chunk", "content": "..."} - 内容块
            - {"type": "done", "sources": [...]} - 完成标记
        """
        # 创建流式输出处理器（包含队列）
        output_handler = StreamOutputHandler()
        # 将 output_handler 设置为实例变量，以便节点可以访问
        self.output_handler = output_handler
        
        # 初始化 State
        messages = []
        if history:
            for msg in history:
                if msg["role"] == "user":
                    messages.append(HumanMessage(content=msg["content"]))
                elif msg["role"] == "assistant":
                    messages.append(AIMessage(content=msg["content"]))
        
        # 添加当前用户问题
        messages.append(HumanMessage(content=question))
        
        # 从 config 中提取文档过滤列表
        document_filter = None
        
        if config:
            if "document_names" in config:
                document_filter = config["document_names"]
                if not isinstance(document_filter, list):
                    document_filter = [document_filter] if document_filter else None
        
        initial_state: RAGState = {
            "messages": messages,
            "question": question,
            "retrieved_docs": [],
            "sources": [],
            "need_more_data": False,
            "document_filter": document_filter,
            "use_full_document": None  # None 表示将由系统自动判断
        }
        
        # 构建 config，包含 thread_id 和其他配置
        if thread_id is None:
            thread_id = str(uuid.uuid4())
        
        checkpoint_config = {
            "configurable": {
                "thread_id": thread_id
            }
        }
        
        # 合并用户提供的额外配置
        if config:
            if "configurable" in config:
                checkpoint_config["configurable"].update(config["configurable"])
            else:
                checkpoint_config.update(config)
        
        # 创建两个任务：
        # 1. 执行链式调用（Node 负责给 StreamOutputHandler 传递内容）
        # 2. StreamOutputHandler 从队列中取出内容并返回给前端
        
        async def execute_graph():
            """执行链式调用，Node 会将内容放入队列"""
            try:
                # 执行各个节点，节点在执行过程中会将输出放入 output_handler 的队列
                # 传入 config 以支持 checkpoint
                async for event in self.graph.astream(initial_state, config=checkpoint_config):
                    node_name = list(event.keys())[0]
                    state = event[node_name]
                    
                    # 处理 generate 节点
                    if node_name == "generate":
                        # _generate_node 已经在节点内部处理了流式输出并传递给 output_handler
                        # 这里只需要提取来源信息并发送完成标记
                        sources = self._extract_sources(state["retrieved_docs"])
                        
                        # 将完成标记放入队列，包含 thread_id
                        output_handler.put_chunk(output_handler.yield_done(sources, thread_id))
                        break
            finally:
                # 关闭队列，表示不再有新的内容
                output_handler.close()
        
        # 启动执行链式调用的任务
        graph_task = asyncio.create_task(execute_graph())
        
        # StreamOutputHandler 从队列中取出内容并返回给前端
        async for chunk in output_handler.stream_output():
            yield chunk
        
        # 等待链式调用任务完成
        await graph_task
