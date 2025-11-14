import { useState, useEffect, useRef, useImperativeHandle, forwardRef, useMemo } from 'react';
import { Input, Button } from 'antd';
import { SendOutlined, PlusOutlined } from '@ant-design/icons';
import MessageList from './MessageList';
import DocumentMention from './DocumentMention';
import { sendChatMessage, getDocuments } from '../services/api';
import type { Message, Document } from '../types';

const { TextArea } = Input;

export type ChatInterfaceRef = {
  addDocumentToInput: (document: Document) => void;
};

const ChatInterface = forwardRef<ChatInterfaceRef>((props, ref) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null); // 当前会话的 thread_id
  const [documents, setDocuments] = useState<Document[]>([]);
  const [mentionVisible, setMentionVisible] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionPosition, setMentionPosition] = useState({ top: 0, left: 0 });
  const [mentionStartIndex, setMentionStartIndex] = useState(-1);
  const textAreaRef = useRef<any>(null);
  const highlightRef = useRef<HTMLDivElement>(null);

  // 渲染带高亮的文本（覆盖层使用）
  const renderHighlightedText = (text: string) => {
    if (!text) return null;
    
    const parts: Array<{ text: string; isMention: boolean }> = [];
    const mentionRegex = /@([^\s@]+)/g;
    let lastIndex = 0;
    let match;
    
    while ((match = mentionRegex.exec(text)) !== null) {
      // 添加 @ 之前的文本
      if (match.index > lastIndex) {
        parts.push({
          text: text.substring(lastIndex, match.index),
          isMention: false,
        });
      }
      
      // 添加 @文档名
      parts.push({
        text: match[0], // 包含 @ 符号
        isMention: true,
      });
      
      lastIndex = mentionRegex.lastIndex;
    }
    
    // 添加剩余的文本
    if (lastIndex < text.length) {
      parts.push({
        text: text.substring(lastIndex),
        isMention: false,
      });
    }
    
    return parts.map((part, index) => {
      if (part.isMention) {
        return (
          <span
            key={index}
            style={{
              backgroundColor: '#e1e4e8',
              color: '#24292e',
              padding: '2px 6px',
              borderRadius: '3px',
              fontSize: '13px',
              fontWeight: 400,
              display: 'inline-block',
              lineHeight: '1.4',
              verticalAlign: 'baseline',
            }}
          >
            {part.text}
          </span>
        );
      }
      return <span key={index}>{part.text}</span>;
    });
  };


  // 将文档添加到输入框（从左侧列表点击时调用）
  const addDocumentToInput = (document: Document) => {
    setInputValue((currentValue) => {
      // 检查输入框中是否已经包含该文档
      const mentionPattern = new RegExp(`@${document.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'g');
      if (mentionPattern.test(currentValue)) {
        // 如果已经存在，不重复添加
        return currentValue;
      }

      // 在输入框末尾添加 @文档名，如果输入框不为空，在前面加一个空格
      const prefix = currentValue.trim() ? ' ' : '';
      const newValue = currentValue + prefix + `@${document.name} `;
      
      // 聚焦到输入框并移动光标到末尾
      setTimeout(() => {
        if (textAreaRef.current?.resizableTextArea?.textArea) {
          const textArea = textAreaRef.current.resizableTextArea.textArea;
          textArea.focus();
          const newCursorPos = newValue.length;
          textArea.setSelectionRange(newCursorPos, newCursorPos);
          // 同步滚动
          if (highlightRef.current) {
            highlightRef.current.scrollTop = textArea.scrollTop;
          }
        }
      }, 0);
      
      return newValue;
    });
  };

  // 暴露方法给父组件
  useImperativeHandle(ref, () => ({
    addDocumentToInput,
  }));

  // 加载文档列表
  useEffect(() => {
    const loadDocuments = async () => {
      try {
        const response = await getDocuments();
        if (response.success) {
          setDocuments(response.documents);
        }
      } catch (error) {
        console.error('Failed to load documents:', error);
      }
    };
    loadDocuments();
  }, []);

  // 创建新会话
  const handleNewChat = () => {
    setMessages([]);
    setThreadId(null); // 重置 thread_id，下次发送消息时会生成新的
    setInputValue('');
    setMentionVisible(false);
  };

  // 解析输入框中的 @文档名，提取文档名列表
  const extractMentionedDocuments = (text: string): string[] => {
    const mentionRegex = /@([^\s@]+)/g;
    const mentioned: string[] = [];
    let match;
    while ((match = mentionRegex.exec(text)) !== null) {
      mentioned.push(match[1]);
    }
    return mentioned;
  };

  // 处理输入框变化，检测 @ 符号
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setInputValue(value);
    
    // 同步滚动
    if (highlightRef.current && textAreaRef.current?.resizableTextArea?.textArea) {
      highlightRef.current.scrollTop = textAreaRef.current.resizableTextArea.textArea.scrollTop;
    }

    // 获取光标位置
    const cursorPosition = e.target.selectionStart;
    
    // 查找光标前的最后一个 @ 符号
    const textBeforeCursor = value.substring(0, cursorPosition);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');
    
    // 检查 @ 符号后是否有空格或换行（如果有，说明已经完成了一个 @ 提及）
    if (lastAtIndex !== -1) {
      const textAfterAt = textBeforeCursor.substring(lastAtIndex + 1);
      // 如果 @ 后面有空格、换行或已经是另一个 @，则关闭下拉菜单
      if (textAfterAt.includes(' ') || textAfterAt.includes('\n') || textAfterAt.includes('@')) {
        setMentionVisible(false);
        return;
      }
      
      // 获取 @ 后面的搜索文本
      const searchText = textAfterAt;
      
      // 计算下拉菜单位置（显示在输入框上方）
      if (textAreaRef.current?.resizableTextArea?.textArea) {
        const textArea = textAreaRef.current.resizableTextArea.textArea;
        const rect = textArea.getBoundingClientRect();
        
        // 计算 @ 符号的大致位置
        // 获取文本区域的样式
        const style = window.getComputedStyle(textArea);
        const paddingLeft = parseFloat(style.paddingLeft) || 0;
        const paddingTop = parseFloat(style.paddingTop) || 0;
        const lineHeight = parseFloat(style.lineHeight) || 22;
        const fontSize = parseFloat(style.fontSize) || 14;
        
        // 计算当前行号和列号
        const lines = textBeforeCursor.split('\n');
        const currentLine = lines.length - 1;
        const currentLineText = lines[currentLine];
        const colIndex = currentLineText.length;
        
        // 估算字符宽度（中文字符约为字体大小的1.2倍，英文字符约为字体大小的0.6倍）
        // 这里使用平均值
        const avgCharWidth = fontSize * 0.8;
        
        // 计算 @ 符号所在行的位置（当前行的顶部位置）
        const lineTop = rect.top + paddingTop + currentLine * lineHeight + window.scrollY;
        const left = rect.left + paddingLeft + colIndex * avgCharWidth + window.scrollX;
        
        // 设置位置，下拉菜单会使用 transform: translateY(-100%) 向上偏移
        // 这样下拉菜单的底部会对齐到 @ 符号所在行的位置
        setMentionPosition({
          top: lineTop,
          left: left,
        });
      }
      
      setMentionStartIndex(lastAtIndex);
      setMentionSearch(searchText);
      setMentionVisible(true);
    } else {
      setMentionVisible(false);
    }
  };

  // 处理文档选择
  const handleDocumentSelect = (document: Document) => {
    if (mentionStartIndex === -1) return;
    
    // 获取 @ 符号后的文本（包括可能的搜索文本）
    const textBeforeAt = inputValue.substring(0, mentionStartIndex);
    const textAfterMention = inputValue.substring(mentionStartIndex);
    // 找到 @ 后第一个空格、换行或文本结尾
    const match = textAfterMention.match(/^@[^\s@\n]*/);
    const mentionText = match ? match[0] : '';
    const restText = textAfterMention.substring(mentionText.length);
    
    // 替换为 @文档名
    const newValue = textBeforeAt + `@${document.name} ` + restText;
    setInputValue(newValue);
    setMentionVisible(false);
    setMentionStartIndex(-1);
    setMentionSearch('');
    
    // 聚焦到输入框
    setTimeout(() => {
      if (textAreaRef.current?.resizableTextArea?.textArea) {
        const textArea = textAreaRef.current.resizableTextArea.textArea;
        const newCursorPos = textBeforeAt.length + document.name.length + 2; // +2 for @ and space
        textArea.focus();
        textArea.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  };

  const handleSend = async () => {
    if (!inputValue.trim()) {
      return;
    }

    // 关闭文档选择下拉菜单
    setMentionVisible(false);

    // 提取 @ 提及的文档名列表
    const mentionedDocs = extractMentionedDocuments(inputValue);
    
    // 从输入文本中移除 @文档名，只保留问题文本
    let question = inputValue.trim();
    mentionedDocs.forEach((docName) => {
      question = question.replace(new RegExp(`@${docName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'g'), '');
    });
    question = question.trim();

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: inputValue.trim(), // 保存原始输入（包含 @ 提及）
      timestamp: Date.now(),
    };

    // 添加用户消息到列表
    setMessages((prev) => [...prev, userMessage]);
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
          config: mentionedDocs.length > 0 ? { document_names: mentionedDocs } : undefined, // 传递文档过滤列表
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
    // 如果文档选择下拉菜单可见，让 DocumentMention 组件处理键盘事件
    if (mentionVisible) {
      return;
    }
    
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // 处理点击外部关闭下拉菜单
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (mentionVisible && textAreaRef.current?.resizableTextArea?.textArea) {
        const textArea = textAreaRef.current.resizableTextArea.textArea;
        if (!textArea.contains(e.target as Node)) {
          // 检查是否点击在下拉菜单上
          const mentionElement = document.querySelector('[data-mention-dropdown]');
          if (!mentionElement?.contains(e.target as Node)) {
            setMentionVisible(false);
          }
        }
      }
    };

    if (mentionVisible) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [mentionVisible]);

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
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', position: 'relative' }}>
          <div style={{ flex: 1, position: 'relative' }}>
            {/* 高亮覆盖层 */}
            <div
              ref={highlightRef}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                padding: '4px 11px',
                borderRadius: '8px',
                pointerEvents: 'none',
                whiteSpace: 'pre-wrap',
                wordWrap: 'break-word',
                overflow: 'auto',
                fontSize: '14px',
                lineHeight: '1.5715',
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                zIndex: 1,
                border: '1px solid transparent',
              }}
            >
              {renderHighlightedText(inputValue) || <span style={{ color: 'transparent' }}>&nbsp;</span>}
            </div>
            {/* 实际输入框 */}
            <TextArea
              ref={textAreaRef}
              value={inputValue}
              onChange={handleInputChange}
              onKeyPress={handleKeyPress}
              onScroll={(e) => {
                if (highlightRef.current) {
                  highlightRef.current.scrollTop = (e.target as HTMLTextAreaElement).scrollTop;
                  highlightRef.current.scrollLeft = (e.target as HTMLTextAreaElement).scrollLeft;
                }
              }}
              placeholder="询问关于您的文档的问题... (输入 @ 选择文档限定搜索范围)"
              autoSize={{ minRows: 1, maxRows: 4 }}
              disabled={loading}
              style={{
                position: 'relative',
                zIndex: 2,
                backgroundColor: 'transparent',
                borderRadius: '8px',
                resize: 'none',
                color: 'transparent',
                caretColor: '#000',
              }}
            />
          </div>
          <DocumentMention
            documents={documents}
            visible={mentionVisible}
            searchValue={mentionSearch}
            onSelect={handleDocumentSelect}
            onClose={() => setMentionVisible(false)}
            position={mentionPosition}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={handleSend}
            loading={loading}
            disabled={!inputValue.trim()}
            style={{
              minWidth: '80px',
              borderRadius: '8px',
              alignSelf: 'flex-end',
              height: '32px',
            }}
          >
            发送
          </Button>
        </div>
      </div>
    </div>
  );
});

ChatInterface.displayName = 'ChatInterface';

export default ChatInterface;
export type { ChatInterfaceRef };
