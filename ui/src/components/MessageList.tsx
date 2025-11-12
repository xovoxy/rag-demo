import { useEffect, useRef, useState } from 'react';
import { Typography, Spin, Button, Space, message } from 'antd';
import { RobotOutlined, LikeOutlined, DislikeOutlined, ShareAltOutlined, CopyOutlined, FileTextOutlined } from '@ant-design/icons';
import type { Message } from '../types';

const { Text, Paragraph } = Typography;

interface MessageListProps {
  messages: Message[];
  loading?: boolean;
}

const MessageList: React.FC<MessageListProps> = ({ messages, loading }) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // 自动滚动到底部
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const handleCopy = async (content: string, messageId: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(messageId);
      message.success('已复制到剪贴板');
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      message.error('复制失败');
    }
  };

  const handleLike = () => {
    message.success('感谢您的反馈');
  };

  const handleDislike = () => {
    message.info('我们会改进回答质量');
  };

  const handleShare = () => {
    message.info('分享功能开发中');
  };

  return (
    <div
      ref={listRef}
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '24px',
        backgroundColor: '#ffffff',
      }}
    >
      {messages.length === 0 && !loading && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: '#8c8c8c',
          }}
        >
          <RobotOutlined style={{ fontSize: '48px', marginBottom: '16px' }} />
          <Text type="secondary">开始提问，获取知识库中的答案</Text>
        </div>
      )}

      {messages.map((item) => (
        <div
          key={item.id}
          style={{
            marginBottom: '32px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: item.role === 'user' ? 'flex-end' : 'flex-start',
          }}
        >
          {item.role === 'user' ? (
            // 用户消息
            <div
              style={{
                maxWidth: '70%',
                backgroundColor: '#1890ff',
                color: '#ffffff',
                padding: '12px 16px',
                borderRadius: '12px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                wordBreak: 'break-word',
              }}
            >
              <Text style={{ color: '#ffffff' }}>{item.content}</Text>
            </div>
          ) : (
            // AI 回答
            <div style={{ maxWidth: '85%', width: '100%' }}>
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #f0f0f0',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                  marginBottom: '12px',
                }}
              >
                <div style={{ marginBottom: '12px' }}>
                  <Paragraph style={{ margin: 0, color: '#262626' }}>
                    {item.content}
                  </Paragraph>
                </div>

                {/* 交互按钮 */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px',
                    paddingTop: '12px',
                    borderTop: '1px solid #f0f0f0',
                  }}
                >
                  <Space>
                    <Button
                      type="text"
                      icon={<LikeOutlined />}
                      size="small"
                      onClick={handleLike}
                      style={{ color: '#8c8c8c' }}
                    >
                      有用
                    </Button>
                    <Button
                      type="text"
                      icon={<DislikeOutlined />}
                      size="small"
                      onClick={handleDislike}
                      style={{ color: '#8c8c8c' }}
                    >
                      无用
                    </Button>
                    <Button
                      type="text"
                      icon={<ShareAltOutlined />}
                      size="small"
                      onClick={handleShare}
                      style={{ color: '#8c8c8c' }}
                    >
                      分享
                    </Button>
                    <Button
                      type="text"
                      icon={<CopyOutlined />}
                      size="small"
                      onClick={() => handleCopy(item.content, item.id)}
                      style={{ color: copiedId === item.id ? '#1890ff' : '#8c8c8c' }}
                    >
                      {copiedId === item.id ? '已复制' : '复制'}
                    </Button>
                  </Space>
                </div>
              </div>

              {/* 来源文档 */}
              {item.sources && item.sources.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <Text type="secondary" style={{ fontSize: '12px', fontWeight: 500 }}>
                    来源文档:
                  </Text>
                  <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {item.sources.map((source, index) => (
                      <div
                        key={index}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '8px 12px',
                          backgroundColor: '#fafafa',
                          borderRadius: '6px',
                          cursor: source.url ? 'pointer' : 'default',
                        }}
                        onClick={() => {
                          if (source.url) {
                            window.open(source.url, '_blank');
                          }
                        }}
                      >
                        <FileTextOutlined style={{ color: '#1890ff' }} />
                        <Text style={{ fontSize: '13px', flex: 1 }}>{source.name}</Text>
                        {source.url && (
                          <Text type="secondary" style={{ fontSize: '12px' }}>
                            查看文档
                          </Text>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ))}

      {loading && (
        <div style={{ textAlign: 'center', padding: '20px' }}>
          <Spin size="large" />
          <div style={{ marginTop: '12px' }}>
            <Text type="secondary">正在思考...</Text>
          </div>
        </div>
      )}
    </div>
  );
};

export default MessageList;
