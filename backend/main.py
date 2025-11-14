"""
FastAPI 后端主应用
实现 RAG 知识库系统的 API 接口
"""
import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv
import json
load_dotenv()

from utils.file_handler import save_uploaded_file, validate_file_type, validate_file_size
from component.tools.rag import RAG
from component.agents import ChatAgent

# 创建 FastAPI 应用实例
app = FastAPI(
    title="RAG 知识库系统 API",
    description="RAG 知识库系统的后端 API 接口",
    version="1.0.0"
)
rag = RAG()
chat_agent = ChatAgent(rag)

# 配置 CORS，允许跨域请求
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 生产环境应该设置为具体的前端域名
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 创建上传文件存储目录
UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

# 文件大小限制：50MB
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB in bytes

# 支持的文件类型
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".doc"}


@app.post("/api/upload")
async def upload_files(files: List[UploadFile] = File(...)):
    """
    文件上传接口
    
    支持批量上传多个文件，文件类型包括：PDF, DOCX, TXT, MD 等
    单个文件大小限制：50MB
    
    Args:
        files: 文件列表
        
    Returns:
        {
            "success": bool,
            "message": str,
            "fileIds": List[str] (可选)
        }
    """
    if not files:
        raise HTTPException(
            status_code=400,
            detail={
                "success": False,
                "message": "文件上传失败：未提供文件"
            }
        )
    
    file_ids = []
    errors = []
    
    try:
        for file in files:
            # 验证文件类型
            file_ext = Path(file.filename).suffix.lower()
            if not validate_file_type(file_ext, ALLOWED_EXTENSIONS):
                errors.append(f"{file.filename}: 文件格式不支持")
                continue
            
            # 读取文件内容以验证大小
            content = await file.read()
            file_size = len(content)
            
            # 验证文件大小
            if not validate_file_size(file_size, MAX_FILE_SIZE):
                errors.append(f"{file.filename}: 文件大小超过限制（最大 50MB）")
                continue
            
            # 生成唯一文件ID
            file_id = str(uuid.uuid4())
            
            # 保存文件（使用已读取的内容）
            saved_path = save_uploaded_file(content, file.filename, file_id, UPLOAD_DIR)
            
            # 加载文件到向量数据库，传递原始文件名
            if saved_path:
                rag.load_file([saved_path], original_filename=file.filename)
            
            if saved_path:
                file_ids.append(file_id)
            else:
                errors.append(f"{file.filename}: 文件保存失败")
        
        # 如果有文件成功上传
        if file_ids:
            message = f"成功上传 {len(file_ids)} 个文件"
            if errors:
                message += f"，{len(errors)} 个文件上传失败"
            
            return {
                "success": True,
                "message": message,
                "fileIds": file_ids
            }
        else:
            # 所有文件都上传失败
            error_msg = "文件上传失败"
            if errors:
                error_msg += "：" + "；".join(errors[:3])  # 最多显示3个错误
                if len(errors) > 3:
                    error_msg += f"等共 {len(errors)} 个错误"
            
            return JSONResponse(
                status_code=400,
                content={
                    "success": False,
                    "message": error_msg
                }
            )
    
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "message": f"文件上传失败：{str(e)}"
            }
        )
 
class ChatRequest(BaseModel):
    """Chat 请求模型"""
    question: str
    history: Optional[List[dict]] = None
    thread_id: Optional[str] = None  # 对话线程ID，用于 checkpoint 恢复
    config: Optional[dict] = None  # 额外的配置参数
    # config 中可以包含：
    # - document_names: List[str] - 文档过滤列表
    # 注意：是否使用完整文档由系统根据问题类型自动判断，无需手动指定


@app.post("/api/chat")
async def chat(request: ChatRequest):
    """
    Chat 接口，支持流式输出
    
    Args:
        request: ChatRequest，包含 question 和 history
    
    Returns:
        StreamingResponse: SSE格式的流式响应
    """
    async def generate():
        """生成流式响应"""
        try:
            async for chunk in chat_agent.astream(
                question=request.question,
                history=request.history,
                thread_id=request.thread_id,
                config=request.config
            ):
                # 格式化为SSE格式
                data = json.dumps(chunk, ensure_ascii=False)
                yield f"data: {data}\n\n"
        except Exception as e:
            # 发送错误信息
            error_data = json.dumps({
                "type": "error",
                "content": str(e)
            }, ensure_ascii=False)
            yield f"data: {error_data}\n\n"
    
    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


@app.get("/")
async def root():
    """根路径，返回 API 信息"""
    return {
        "message": "RAG 知识库系统 API",
        "version": "1.0.0",
        "endpoints": {
            "upload": "/api/upload",
            "chat": "/api/chat"
        }
    }


@app.get("/api/documents")
async def get_documents():
    """
    获取已上传的文档列表（只返回PDF文件）
    
    Returns:
        {
            "success": bool,
            "documents": List[Dict] - 文档列表，每个文档包含 id, name, uploadTime, size, fileId
        }
    """
    try:
        files = rag.list_files()
        # 只返回PDF文件
        pdf_files = [f for f in files if f.get("file_type", "").lower() == ".pdf"]
        
        # 转换为前端需要的格式
        documents = []
        seen_names = set()  # 用于去重
        
        for file_info in pdf_files:
            file_name = file_info.get("file_name", "")
            file_path_str = file_info.get("file_path", "")
            
            # 去重：如果已经处理过这个文件名，跳过
            if file_name in seen_names:
                continue
            seen_names.add(file_name)
            
            # 从metadata中的file_path获取文件信息
            file_path = None
            if file_path_str:
                file_path = Path(file_path_str)
                if not file_path.exists():
                    file_path = None
            
            if file_path and file_path.exists():
                stat = file_path.stat()
                documents.append({
                    "id": file_name,  # 使用文件名作为ID
                    "name": file_name,
                    "uploadTime": int(stat.st_mtime * 1000),  # 转换为毫秒时间戳
                    "size": stat.st_size,
                    "fileId": file_path.stem,  # 文件ID（不含扩展名）
                })
            else:
                # 如果找不到文件，仍然返回基本信息
                documents.append({
                    "id": file_name,
                    "name": file_name,
                    "uploadTime": 0,
                    "size": 0,
                })
        
        # 按上传时间倒序排列（最新的在前）
        documents.sort(key=lambda x: x.get("uploadTime", 0), reverse=True)
        
        return {
            "success": True,
            "documents": documents
        }
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "message": f"获取文档列表失败：{str(e)}",
                "documents": []
            }
        )


@app.delete("/api/documents/{document_name}")
async def delete_document(document_name: str):
    """
    删除文档接口
    
    删除操作包括：
    1. 从向量数据库中删除文档的所有chunks
    2. 删除服务器上的文件
    
    Args:
        document_name: 文档名称（文件名）
        
    Returns:
        {
            "success": bool,
            "message": str
        }
    """
    try:
        # 1. 从向量数据库中查找该文档的所有chunks，获取file_path信息
        files = rag.list_files()
        target_file = None
        for file_info in files:
            if file_info.get("file_name") == document_name:
                target_file = file_info
                break
        
        if not target_file:
            return JSONResponse(
                status_code=404,
                content={
                    "success": False,
                    "message": f"文档 '{document_name}' 不存在"
                }
            )
        
        file_path_str = target_file.get("file_path", "")
        
        # 2. 从向量数据库中删除文档的所有chunks
        delete_success = rag.delete_file(filter={"file_name": document_name})
        
        if not delete_success:
            return JSONResponse(
                status_code=500,
                content={
                    "success": False,
                    "message": f"从向量数据库删除文档 '{document_name}' 失败"
                }
            )
        
        # 3. 删除服务器上的文件
        file_deleted = False
        if file_path_str:
            file_path = Path(file_path_str)
            if file_path.exists():
                try:
                    file_path.unlink()
                    file_deleted = True
                except Exception as e:
                    print(f"删除文件失败: {e}")
                    # 即使文件删除失败，向量数据库已经删除了，也算部分成功
        
        return {
            "success": True,
            "message": f"文档 '{document_name}' 删除成功"
        }
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "message": f"删除文档失败：{str(e)}"
            }
        )


@app.get("/health")
async def health_check():
    """健康检查接口"""
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn
    
    # 从环境变量获取端口，默认 8000
    port = int(os.getenv("PORT", 8000))
    
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=port,
        reload=True  # 开发模式，自动重载
    )

