import { useState } from 'react';
import { Input, Button } from 'antd';
import { SendOutlined } from '@ant-design/icons';
import MessageList from './MessageList';
import { sendChatMessage } from '../services/api';
import type { Message } from '../types';

const { TextArea } = Input;

const ChatInterface: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);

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

    try {
      // 构建历史消息（用于上下文）
      const history = messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

      // 调用问答接口
      const response = await sendChatMessage({
        question,
        history,
      });

      if (response.success) {
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: response.answer,
          timestamp: Date.now(),
          sources: response.sources, // 添加来源文档
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        throw new Error(response.error || '获取回答失败');
      }
    } catch (error: any) {
      console.error('Chat error:', error);
      // 可以添加错误消息到对话中
    } finally {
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
