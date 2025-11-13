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
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
load_dotenv()

from utils.file_handler import save_uploaded_file, validate_file_type, validate_file_size
from component.rag.rag import RAG

# 创建 FastAPI 应用实例
app = FastAPI(
    title="RAG 知识库系统 API",
    description="RAG 知识库系统的后端 API 接口",
    version="1.0.0"
)
rag = RAG()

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
            
            rag.load_file([saved_path])
            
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
 
@app.post("/api/chat")       
async def chat(query: str, files: Optional[list[str]] = None):
    print(f"query: {query}, files: {files}")
    return {
        "success": True,
        "message": "Chat successful",
        "data": {
            "query": query,
            "files": files
        }
    }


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

