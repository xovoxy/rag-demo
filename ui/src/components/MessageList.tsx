import { useEffect, useRef, useState } from 'react';
import { Typography, Spin, Button, Space, message, Collapse } from 'antd';
import { RobotOutlined, LikeOutlined, DislikeOutlined, ShareAltOutlined, CopyOutlined, FileTextOutlined } from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Message } from '../types';

const { Text, Paragraph } = Typography;

interface MessageListProps {
  messages: Message[];
  loading?: boolean;
}

const MessageList: React.FC<MessageListProps> = ({ messages, loading }) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // 跟踪正在流式更新的消息ID，自动展开思考内容
  const [streamingMessageIds, setStreamingMessageIds] = useState<Set<string>>(new Set());
  // 跟踪已展开的思考内容（一旦展开就保持展开）
  const [expandedReasoningIds, setExpandedReasoningIds] = useState<Set<string>>(new Set());
  // 存储每个消息的思考内容容器的 ref
  const reasoningRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // 自动滚动到底部
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  // 检测正在流式更新的消息（只标记最新的消息）
  useEffect(() => {
    const streamingIds = new Set<string>();
    // 只有当 loading 为 true 时，才标记为流式更新中
    if (loading) {
      // 找到最后一个 assistant 消息
      const lastAssistantMessage = [...messages].reverse().find((msg) => msg.role === 'assistant');
      
      if (lastAssistantMessage) {
        streamingIds.add(lastAssistantMessage.id);
        // 流式更新时自动展开，并标记为已展开（保持展开状态）
        setExpandedReasoningIds((prev) => new Set(prev).add(lastAssistantMessage.id));
      }
    }
    setStreamingMessageIds(streamingIds);
  }, [messages, loading]);

  // 当思考内容更新时，自动滚动到底部
  useEffect(() => {
    messages.forEach((msg) => {
      if (msg.role === 'assistant' && msg.reasoning) {
        const reasoningRef = reasoningRefs.current.get(msg.id);
        if (reasoningRef) {
          reasoningRef.scrollTop = reasoningRef.scrollHeight;
        }
      }
    });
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
              {/* 思考过程（可折叠，流式更新时自动展开，展开后保持展开） */}
              {item.reasoning && (
                <div style={{ marginBottom: '12px' }}>
                  <Collapse
                    ghost
                    activeKey={expandedReasoningIds.has(item.id) ? ['reasoning'] : []}
                    onChange={(keys) => {
                      if (keys.includes('reasoning')) {
                        setExpandedReasoningIds((prev) => new Set(prev).add(item.id));
                      } else {
                        setExpandedReasoningIds((prev) => {
                          const next = new Set(prev);
                          next.delete(item.id);
                          return next;
                        });
                      }
                    }}
                    items={[
                      {
                        key: 'reasoning',
                        label: (
                          <Text type="secondary" style={{ fontSize: '13px' }}>
                            查看思考过程
                          </Text>
                        ),
                        children: (
                          <div
                            ref={(el) => {
                              if (el) {
                                reasoningRefs.current.set(item.id, el);
                              } else {
                                reasoningRefs.current.delete(item.id);
                              }
                            }}
                            style={{
                              backgroundColor: '#f5f5f5',
                              padding: '12px',
                              borderRadius: '8px',
                              marginTop: '8px',
                              border: '1px solid #e8e8e8',
                              maxHeight: '400px',
                              overflowY: 'auto',
                            }}
                          >
                            <Paragraph
                              style={{
                                margin: 0,
                                color: '#595959',
                                fontSize: '13px',
                                whiteSpace: 'pre-wrap',
                                fontFamily: 'monospace',
                              }}
                            >
                              {item.reasoning}
                            </Paragraph>
                            {streamingMessageIds.has(item.id) && (
                              <div
                                style={{
                                  marginTop: '12px',
                                  paddingTop: '12px',
                                  borderTop: '1px solid #e8e8e8',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                }}
                              >
                                <Spin size="small" />
                                <Text type="secondary" style={{ fontSize: '12px', color: '#1890ff' }}>
                                  正在思考...
                                </Text>
                              </div>
                            )}
                          </div>
                        ),
                      },
                    ]}
                    style={{
                      backgroundColor: '#fafafa',
                      border: '1px solid #f0f0f0',
                      borderRadius: '8px',
                    }}
                  />
                </div>
              )}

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
                <div 
                  style={{ 
                    marginBottom: '12px',
                    color: '#262626',
                    lineHeight: '1.8',
                  }}
                  className="markdown-content"
                >
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      // 自定义标题样式
                      h1: ({node, ...props}) => <h1 style={{ fontSize: '24px', fontWeight: 'bold', marginTop: '24px', marginBottom: '16px', color: '#262626' }} {...props} />,
                      h2: ({node, ...props}) => <h2 style={{ fontSize: '20px', fontWeight: 'bold', marginTop: '20px', marginBottom: '12px', color: '#262626' }} {...props} />,
                      h3: ({node, ...props}) => <h3 style={{ fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '10px', color: '#262626' }} {...props} />,
                      h4: ({node, ...props}) => <h4 style={{ fontSize: '16px', fontWeight: 'bold', marginTop: '14px', marginBottom: '8px', color: '#262626' }} {...props} />,
                      // 自定义段落样式
                      p: ({node, ...props}) => <p style={{ margin: '0 0 12px 0', lineHeight: '1.8' }} {...props} />,
                      // 自定义列表样式
                      ul: ({node, ...props}) => <ul style={{ margin: '0 0 12px 0', paddingLeft: '24px' }} {...props} />,
                      ol: ({node, ...props}) => <ol style={{ margin: '0 0 12px 0', paddingLeft: '24px' }} {...props} />,
                      li: ({node, ...props}) => <li style={{ marginBottom: '6px', lineHeight: '1.8' }} {...props} />,
                      // 自定义代码块样式
                      code: ({node, inline, ...props}: any) => 
                        inline ? (
                          <code style={{ 
                            backgroundColor: '#f5f5f5', 
                            padding: '2px 6px', 
                            borderRadius: '4px',
                            fontSize: '0.9em',
                            fontFamily: 'monospace',
                            color: '#e83e8c'
                          }} {...props} />
                        ) : (
                          <code style={{ 
                            display: 'block',
                            backgroundColor: '#f5f5f5', 
                            padding: '12px', 
                            borderRadius: '6px',
                            fontSize: '0.9em',
                            fontFamily: 'monospace',
                            overflow: 'auto',
                            margin: '12px 0',
                            lineHeight: '1.6'
                          }} {...props} />
                        ),
                      // 自定义引用样式
                      blockquote: ({node, ...props}) => <blockquote style={{ 
                        borderLeft: '4px solid #1890ff', 
                        paddingLeft: '16px', 
                        margin: '12px 0',
                        color: '#595959',
                        fontStyle: 'italic'
                      }} {...props} />,
                      // 自定义链接样式
                      a: ({node, ...props}) => <a style={{ color: '#1890ff', textDecoration: 'none' }} target="_blank" rel="noopener noreferrer" {...props} />,
                      // 自定义表格样式
                      table: ({node, ...props}) => <table style={{ 
                        width: '100%', 
                        borderCollapse: 'collapse', 
                        margin: '12px 0',
                        border: '1px solid #e8e8e8'
                      }} {...props} />,
                      th: ({node, ...props}) => <th style={{ 
                        backgroundColor: '#fafafa', 
                        padding: '8px 12px', 
                        textAlign: 'left',
                        border: '1px solid #e8e8e8',
                        fontWeight: 'bold'
                      }} {...props} />,
                      td: ({node, ...props}) => <td style={{ 
                        padding: '8px 12px', 
                        border: '1px solid #e8e8e8'
                      }} {...props} />,
                      // 自定义分隔线样式
                      hr: ({node, ...props}) => <hr style={{ 
                        border: 'none', 
                        borderTop: '1px solid #e8e8e8', 
                        margin: '20px 0'
                      }} {...props} />,
                    }}
                  >
                    {item.content}
                  </ReactMarkdown>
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

    </div>
  );
};

export default MessageList;
