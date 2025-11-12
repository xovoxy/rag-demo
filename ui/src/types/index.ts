// 文件上传相关类型
export interface UploadResponse {
  success: boolean;
  message: string;
  fileIds?: string[];
}

export interface UploadFile {
  uid: string;
  name: string;
  status?: 'uploading' | 'done' | 'error';
  percent?: number;
  response?: UploadResponse;
}

// 文档相关类型
export interface Document {
  id: string;
  name: string;
  uploadTime: number;
  size?: number;
  fileId?: string;
}

// 消息和对话相关类型
export interface SourceDocument {
  id: string;
  name: string;
  url?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  sources?: SourceDocument[]; // AI回答的来源文档
}

export interface ChatRequest {
  question: string;
  history?: Array<{
    role: string;
    content: string;
  }>;
}

export interface ChatResponse {
  success: boolean;
  answer: string;
  error?: string;
  sources?: SourceDocument[]; // 来源文档列表
}

