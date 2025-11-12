"""
文件处理工具模块
"""
import os
from pathlib import Path
from typing import Set, Optional


def validate_file_type(file_ext: str, allowed_extensions: Set[str]) -> bool:
    """
    验证文件类型是否允许
    
    Args:
        file_ext: 文件扩展名（如 .pdf）
        allowed_extensions: 允许的扩展名集合
        
    Returns:
        bool: 是否允许
    """
    return file_ext.lower() in allowed_extensions


def validate_file_size(file_size: int, max_size: int) -> bool:
    """
    验证文件大小是否在限制范围内
    
    Args:
        file_size: 文件大小（字节）
        max_size: 最大文件大小（字节）
        
    Returns:
        bool: 是否在限制范围内
    """
    return file_size <= max_size


def save_uploaded_file(content: bytes, filename: str, file_id: str, upload_dir: Path) -> Optional[Path]:
    """
    保存上传的文件
    
    Args:
        content: 文件内容（字节）
        filename: 原始文件名
        file_id: 文件唯一ID
        upload_dir: 上传目录路径
        
    Returns:
        Path: 保存的文件路径，失败返回 None
    """
    try:
        # 获取文件扩展名
        file_ext = Path(filename).suffix
        
        # 构建保存路径：uploads/{file_id}{ext}
        save_path = upload_dir / f"{file_id}{file_ext}"
        
        # 写入文件
        with open(save_path, "wb") as f:
            f.write(content)
        
        return save_path
    
    except Exception as e:
        print(f"保存文件失败: {e}")
        return None


def get_file_path(file_id: str, upload_dir: Path) -> Optional[Path]:
    """
    根据文件ID获取文件路径
    
    Args:
        file_id: 文件唯一ID
        upload_dir: 上传目录路径
        
    Returns:
        Path: 文件路径，不存在返回 None
    """
    # 尝试常见的文件扩展名
    extensions = [".pdf", ".docx", ".txt", ".md", ".doc"]
    
    for ext in extensions:
        file_path = upload_dir / f"{file_id}{ext}"
        if file_path.exists():
            return file_path
    
    return None


def delete_file(file_id: str, upload_dir: Path) -> bool:
    """
    删除文件
    
    Args:
        file_id: 文件唯一ID
        upload_dir: 上传目录路径
        
    Returns:
        bool: 是否删除成功
    """
    file_path = get_file_path(file_id, upload_dir)
    
    if file_path and file_path.exists():
        try:
            file_path.unlink()
            return True
        except Exception as e:
            print(f"删除文件失败: {e}")
            return False
    
    return False

