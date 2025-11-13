from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_chroma import Chroma
from langchain_community.embeddings import dashscope
from langchain_core.vectorstores.base import VectorStoreRetriever
from typing import List, Dict, Optional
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
                
                for chunk in chunks:
                    chunk.metadata = {
                        **chunk.metadata,
                        "file_name": file_name,  # 保存原始文件名
                        "file_type": Path(file).suffix,
                        "file_path": str(file),  # 保存实际文件路径，便于匹配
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
    