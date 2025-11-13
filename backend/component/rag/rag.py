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
        
    def load_file(self, files: List[str]):
        for file in files:
            if Path(file).suffix.lower() == ".pdf":
                loader = PyPDFLoader(file_path=file)
                document = loader.load()

                chunks = self.text_splitter.split_documents(document)
                
                for chunk in chunks:
                    chunk.metadata = {
                        **chunk.metadata,
                        "file_name": Path(file).name,
                        "file_type": Path(file).suffix,
                    }  
                self.vector_store.add_documents(chunks)
                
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
    