from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_chroma import Chroma
from langchain_community.embeddings import dashscope
from langchain_core.vectorstores.base import VectorStoreRetriever
from langchain_core.documents import Document
from typing import List, Dict, Optional, Set
import os
from pathlib import Path

embeddings = dashscope.DashScopeEmbeddings(model="text-embedding-v4", dashscope_api_key=os.getenv("DASHSCOPE_API_KEY"))

class RAG:
    def __init__(self):
        self.vector_store = Chroma(persist_directory="./db", embedding_function=embeddings, collection_name="rag")
        self.text_splitter = RecursiveCharacterTextSplitter(chunk_size=512, chunk_overlap=100)
        
    def load_file(self, files: List[str], original_filename: Optional[str] = None):
        """
        加载文件到向量数据库
        
        Args:
            files: 文件路径列表
            original_filename: 原始文件名（可选），如果不提供则使用文件路径中的文件名
        """
        for file in files:
            if Path(file).suffix.lower() == ".pdf":
                loader = PyPDFLoader(file_path=file)
                document = loader.load()

                chunks = self.text_splitter.split_documents(document)
                
                # 使用原始文件名（如果提供），否则使用文件路径中的文件名
                file_name = original_filename if original_filename else Path(file).name
                
                for idx, chunk in enumerate(chunks):
                    chunk.metadata = {
                        **chunk.metadata,
                        "file_name": file_name,  # 保存原始文件名
                        "file_type": Path(file).suffix,
                        "file_path": str(file),  # 保存实际文件路径，便于匹配
                        "chunk_index": idx,  # 保存 chunk 索引
                        "total_chunks": len(chunks),  # 保存总 chunk 数
                    }
                
                print(f"Debug: Loading file {file_name}, path: {file}, chunks: {len(chunks)}")
                self.vector_store.add_documents(chunks)
                print(f"Debug: File {file_name} added to vector store")
                
    def retriever(self, k: int = 5, filter: Optional[Dict] = None) -> VectorStoreRetriever:
        return self.vector_store.as_retriever(search_kwargs={"k": k, "filter": filter})
    
    
    def delete_file(self, filter: Dict):
        try:
            results = self.vector_store.get(where=filter)
            ids = [result["id"] for result in results]
            self.vector_store.delete(ids=ids)
        except Exception as e:
            print(f"删除文件失败: {e}")
            return False
        return True
    
    def list_files(self) -> List[Dict]:
        """
        获取已上传的文件列表（去重）
        
        Returns:
            List[Dict]: 文件列表，每个文件包含 file_name, file_type 等信息
        """
        try:
            # 从向量数据库中获取所有文档的metadata
            # Chroma 的 get() 方法返回格式: {"ids": [...], "metadatas": [[{...}], [{...}]], ...}
            # 注意：如果没有传入任何参数，get() 可能返回空字典或抛出异常
            results = self.vector_store.get()
            
            # 使用字典去重，key为file_name
            files_map = {}
            
            # Chroma 返回的格式是 {"ids": [...], "metadatas": [[{...}], [{...}]], ...}
            if isinstance(results, dict):
                metadatas = results.get("metadatas", [])
                
                for metadata_list in metadatas:
                    if metadata_list:  # 确保不是空列表
                        # metadata_list 是一个列表，包含一个或多个 metadata 字典
                        # 通常每个文档只有一个 metadata，所以取第一个
                        metadata = metadata_list[0] if isinstance(metadata_list, list) and len(metadata_list) > 0 else metadata_list
                        
                        if isinstance(metadata, dict):
                            file_name = metadata.get("file_name")
                            file_type = metadata.get("file_type", "")
                            file_path = metadata.get("file_path", "")
                            
                            if file_name and file_name not in files_map:
                                files_map[file_name] = {
                                    "file_name": file_name,
                                    "file_type": file_type,
                                    "file_path": file_path,
                                }
            
            return list(files_map.values())
        except Exception as e:
            print(f"获取文件列表失败: {e}")
            import traceback
            traceback.print_exc()
            return []
    
    def load_full_document(self, file_path: str) -> Optional[Document]:
        """
        从文件路径加载完整文档内容
        
        Args:
            file_path: 文件路径
            
        Returns:
            Document: 完整文档，如果加载失败返回 None
        """
        try:
            if not Path(file_path).exists():
                print(f"文件不存在: {file_path}")
                return None
            
            if Path(file_path).suffix.lower() == ".pdf":
                loader = PyPDFLoader(file_path=file_path)
                documents = loader.load()
                
                # 合并所有页面内容
                full_content = "\n\n".join([doc.page_content for doc in documents])
                
                # 获取第一个文档的 metadata 作为基础
                metadata = documents[0].metadata if documents else {}
                
                # 从向量数据库中获取文件信息（尝试获取原始文件名）
                file_name = Path(file_path).name
                try:
                    results = self.vector_store.get(where={"file_path": file_path})
                    if results and results.get("metadatas"):
                        metadatas = results["metadatas"]
                        # Chroma 返回的格式可能是 [[{...}], [{...}]] 或 [{...}, {...}]
                        if metadatas and len(metadatas) > 0:
                            chunk_metadata = metadatas[0]
                            # 如果是嵌套列表，取第一个元素
                            if isinstance(chunk_metadata, list) and len(chunk_metadata) > 0:
                                chunk_metadata = chunk_metadata[0]
                            if isinstance(chunk_metadata, dict):
                                file_name = chunk_metadata.get("file_name", file_name)
                except Exception as e:
                    # 如果获取 metadata 失败，使用默认文件名
                    print(f"获取文件 metadata 失败，使用默认文件名: {e}")
                
                return Document(
                    page_content=full_content,
                    metadata={
                        **metadata,
                        "file_name": file_name,
                        "file_path": file_path,
                        "file_type": Path(file_path).suffix,
                        "is_full_document": True,
                    }
                )
            else:
                print(f"不支持的文件类型: {Path(file_path).suffix}")
                return None
        except Exception as e:
            print(f"加载完整文档失败: {e}")
            import traceback
            traceback.print_exc()
            return None
    
    def load_full_documents_from_chunks(self, chunks: List[Document]) -> List[Document]:
        """
        从检索到的 chunks 中提取文档路径，然后加载完整文档
        
        Args:
            chunks: 检索到的文档 chunks
            
        Returns:
            List[Document]: 完整文档列表（去重）
        """
        # 提取唯一的文件路径
        file_paths: Set[str] = set()
        file_name_to_path: Dict[str, str] = {}
        
        for chunk in chunks:
            file_path = chunk.metadata.get("file_path")
            file_name = chunk.metadata.get("file_name")
            
            if file_path and Path(file_path).exists():
                file_paths.add(file_path)
                if file_name:
                    file_name_to_path[file_name] = file_path
            elif file_name and file_name in file_name_to_path:
                # 如果只有文件名，尝试使用已映射的路径
                file_paths.add(file_name_to_path[file_name])
        
        # 加载完整文档
        full_documents = []
        for file_path in file_paths:
            doc = self.load_full_document(file_path)
            if doc:
                full_documents.append(doc)
        
        return full_documents
    
    def two_step_retrieve(
        self, 
        query: str, 
        k: int = 5, 
        filter: Optional[Dict] = None,
        use_full_document: bool = False
    ) -> List[Document]:
        """
        Two-step retrieval: 先检索 chunks，然后可选择加载完整文档
        
        Args:
            query: 查询文本
            k: 检索的 chunk 数量
            filter: 过滤条件
            use_full_document: 是否加载完整文档（True）还是只返回 chunks（False）
            
        Returns:
            List[Document]: 检索到的文档（chunks 或完整文档）
        """
        # Step 1: 检索相关 chunks
        retriever = self.retriever(k=k, filter=filter)
        chunks = retriever.invoke(query)
        
        if not use_full_document:
            # 只返回 chunks
            return chunks
        
        # Step 2: 从 chunks 中提取文档路径，加载完整文档
        full_documents = self.load_full_documents_from_chunks(chunks)
        
        # 如果加载失败，回退到使用 chunks
        if not full_documents:
            print("警告: 无法加载完整文档，回退到使用 chunks")
            return chunks
        
        return full_documents
    