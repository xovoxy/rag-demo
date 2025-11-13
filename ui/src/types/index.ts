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
  reasoning?: string; // 思考过程内容
}

export interface ChatRequest {
  question: string;
  history?: Array<{
    role: string;
    content: string;
  }>;
  thread_id?: string; // 对话线程ID，用于 checkpoint 恢复
  config?: Record<string, any>; // 额外的配置参数
}

export interface ChatResponse {
  success: boolean;
  answer: string;
  error?: string;
  sources?: SourceDocument[]; // 来源文档列表
}

// 流式响应类型
export interface StreamChunk {
  type: 'chunk' | 'done' | 'error' | 'reasoning';
  content?: string;
  sources?: SourceDocument[];
  thread_id?: string; // 对话线程ID，在 done 类型中返回
}

// 流式消息处理回调
export type StreamMessageHandler = (chunk: StreamChunk) => void;

