import axios from 'axios';
import type { UploadResponse, ChatRequest, ChatResponse, StreamMessageHandler, Document } from '../types';

// 从环境变量获取 API 基础 URL，默认为空（需要配置）
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

// 创建 axios 实例
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // 30秒超时
  headers: {
    'Content-Type': 'application/json',
  },
});

// 请求拦截器
apiClient.interceptors.request.use(
  (config) => {
    // 可以在这里添加 token 等认证信息
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 响应拦截器
apiClient.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    // 统一错误处理
    if (error.response) {
      // 服务器返回了错误状态码
      console.error('API Error:', error.response.data);
    } else if (error.request) {
      // 请求已发出但没有收到响应
      console.error('Network Error:', error.message);
    } else {
      // 其他错误
      console.error('Error:', error.message);
    }
    return Promise.reject(error);
  }
);

/**
 * 获取文档列表接口
 * @returns Promise<{ success: boolean; documents: Document[] }>
 */
export const getDocuments = async (): Promise<{ success: boolean; documents: Document[] }> => {
  const response = await apiClient.get<{ success: boolean; documents: Document[] }>('/api/documents');
  return response.data;
};

/**
 * 删除文档接口
 * @param documentName 文档名称
 * @returns Promise<{ success: boolean; message: string }>
 */
export const deleteDocument = async (documentName: string): Promise<{ success: boolean; message: string }> => {
  const response = await apiClient.delete<{ success: boolean; message: string }>(`/api/documents/${encodeURIComponent(documentName)}`);
  return response.data;
};

/**
 * 上传文件接口
 * @param files 要上传的文件列表
 * @returns Promise<UploadResponse>
 */
export const uploadFiles = async (files: File[]): Promise<UploadResponse> => {
  console.log('uploadFiles called with files:', files);
  const formData = new FormData();
  files.forEach((file) => {
    formData.append('files', file);
    console.log('Appended file to FormData:', file.name, file.type, file.size);
  });

  console.log('Sending POST request to /api/upload');
  try {
    const response = await apiClient.post<UploadResponse>('/api/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    console.log('Upload API response:', response);
    return response.data;
  } catch (error: any) {
    console.error('Upload API error:', error);
    throw error;
  }
};

/**
 * 发送问答请求（流式）
 * @param request 问答请求参数
 * @param onChunk 处理每个数据块的函数
 * @returns Promise<void>
 */
export const sendChatMessage = async (
  request: ChatRequest,
  onChunk: StreamMessageHandler
): Promise<void> => {
  const baseURL = API_BASE_URL || '';
  const url = `${baseURL}/api/chat`;
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    if (!response.body) {
      throw new Error('Response body is null');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      
      if (done) {
        break;
      }

      // 解码数据并添加到缓冲区
      buffer += decoder.decode(value, { stream: true });

      // 处理完整的 SSE 消息（以 \n\n 分隔）
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || ''; // 保留最后一个不完整的消息

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.slice(6)); // 移除 'data: ' 前缀
            onChunk(data);
          } catch (e) {
            console.error('Failed to parse SSE data:', e, line);
          }
        }
      }
    }

    // 处理缓冲区中剩余的数据
    if (buffer.trim()) {
      const lines = buffer.split('\n\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.slice(6));
            onChunk(data);
          } catch (e) {
            console.error('Failed to parse SSE data:', e, line);
          }
        }
      }
    }
  } catch (error: any) {
    console.error('Stream error:', error);
    onChunk({
      type: 'error',
      content: error.message || 'Stream request failed',
    });
    throw error;
  }
};

