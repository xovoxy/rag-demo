import { useState } from 'react';
import { Input, Button } from 'antd';
import { SendOutlined, PlusOutlined } from '@ant-design/icons';
import MessageList from './MessageList';
import { sendChatMessage } from '../services/api';
import type { Message } from '../types';

const { TextArea } = Input;

const ChatInterface: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null); // 当前会话的 thread_id

  // 创建新会话
  const handleNewChat = () => {
    setMessages([]);
    setThreadId(null); // 重置 thread_id，下次发送消息时会生成新的
    setInputValue('');
  };

  const handleSend = async () => {
    if (!inputValue.trim()) {
      return;
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: inputValue.trim(),
      timestamp: Date.now(),
    };

    // 添加用户消息到列表
    setMessages((prev) => [...prev, userMessage]);
    const question = inputValue.trim();
    setInputValue('');
    setLoading(true);

    // 如果是第一次请求（threadId 为 null），生成 thread_id
    let currentThreadId = threadId;
    if (!currentThreadId) {
      currentThreadId = crypto.randomUUID();
      setThreadId(currentThreadId);
    }

    // 创建占位符助手消息
    const assistantMessageId = (Date.now() + 1).toString();
    const assistantMessage: Message = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, assistantMessage]);

    try {
      // 构建历史消息（用于上下文）
      const history = messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

      // 调用流式问答接口
      await sendChatMessage(
        {
          question,
          history,
          thread_id: currentThreadId, // 传递 thread_id，第一次请求时使用新生成的
        },
        (chunk) => {
          if (chunk.type === 'reasoning' && chunk.content) {
            // 追加思考内容到助手消息
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? { ...msg, reasoning: (msg.reasoning || '') + chunk.content }
                  : msg
              )
            );
          } else if (chunk.type === 'chunk' && chunk.content) {
            // 追加内容到助手消息
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? { ...msg, content: msg.content + chunk.content }
                  : msg
              )
            );
          } else if (chunk.type === 'done') {
            // 更新来源信息并完成
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? { ...msg, sources: chunk.sources }
                  : msg
              )
            );
            setLoading(false);
            
            // 如果后端返回了 thread_id，使用后端返回的（确保一致性）
            if (chunk.thread_id && !threadId) {
              setThreadId(chunk.thread_id);
            }
          } else if (chunk.type === 'error') {
            // 处理错误
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? { ...msg, content: msg.content || `错误: ${chunk.content || '未知错误'}` }
                  : msg
              )
            );
            setLoading(false);
          }
        }
      );
    } catch (error: any) {
      console.error('Chat error:', error);
      // 更新错误消息
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMessageId
            ? { ...msg, content: msg.content || `错误: ${error.message || '获取回答失败'}` }
            : msg
        )
      );
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: '#ffffff',
      }}
    >
      {/* 顶部工具栏 */}
      <div
        style={{
          padding: '12px 24px',
          borderBottom: '1px solid #f0f0f0',
          backgroundColor: '#ffffff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ fontSize: '16px', fontWeight: 500, color: '#262626' }}>
          {threadId ? '当前会话' : '新会话'}
        </div>
        <Button
          icon={<PlusOutlined />}
          onClick={handleNewChat}
          disabled={loading}
          style={{
            borderRadius: '6px',
          }}
        >
          新建会话
        </Button>
      </div>

      {/* 消息列表区域 */}
      <MessageList messages={messages} loading={loading} />

      {/* 输入区域 */}
      <div
        style={{
          padding: '16px 24px',
          borderTop: '1px solid #f0f0f0',
          backgroundColor: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
          <TextArea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="询问关于您的文档的问题..."
            autoSize={{ minRows: 1, maxRows: 4 }}
            disabled={loading}
            style={{
              flex: 1,
              borderRadius: '8px',
              resize: 'none',
            }}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={handleSend}
            loading={loading}
            disabled={!inputValue.trim()}
            style={{
              height: 'auto',
              minWidth: '80px',
              borderRadius: '8px',
            }}
          >
            发送
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ChatInterface;
