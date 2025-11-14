import { useState, useEffect, useRef } from 'react';
import { AutoComplete, List, Typography } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import type { Document } from '../types';

const { Text } = Typography;

interface DocumentMentionProps {
  documents: Document[];
  visible: boolean;
  searchValue: string;
  onSelect: (document: Document) => void;
  onClose: () => void;
  position: { top: number; left: number };
}

const DocumentMention: React.FC<DocumentMentionProps> = ({
  documents,
  visible,
  searchValue,
  onSelect,
  onClose,
  position,
}) => {
  const [filteredDocs, setFilteredDocs] = useState<Document[]>(documents);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // 根据搜索值过滤文档
  useEffect(() => {
    if (!searchValue) {
      setFilteredDocs(documents);
    } else {
      const filtered = documents.filter((doc) =>
        doc.name.toLowerCase().includes(searchValue.toLowerCase())
      );
      setFilteredDocs(filtered);
    }
    setSelectedIndex(0);
  }, [searchValue, documents]);

  // 处理键盘导航
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // 只在输入框聚焦时处理键盘事件
      const activeElement = document.activeElement;
      const isTextArea = activeElement?.tagName === 'TEXTAREA';
      
      if (!isTextArea) return;
      
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => Math.min(prev + 1, filteredDocs.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        if (filteredDocs[selectedIndex]) {
          onSelect(filteredDocs[selectedIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    // 使用 capture 阶段来确保在输入框处理之前捕获事件
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [visible, selectedIndex, filteredDocs, onSelect, onClose]);

  // 滚动到选中项
  useEffect(() => {
    if (listRef.current && visible) {
      const selectedElement = listRef.current.querySelector(
        `[data-index="${selectedIndex}"]`
      ) as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [selectedIndex, visible]);

  if (!visible || filteredDocs.length === 0) {
    return null;
  }

  return (
    <div
      data-mention-dropdown
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        zIndex: 1000,
        backgroundColor: '#ffffff',
        border: '1px solid #d9d9d9',
        borderRadius: '8px',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
        maxHeight: '300px',
        overflowY: 'auto',
        minWidth: '250px',
        maxWidth: '400px',
        transform: 'translateY(calc(-100% - 8px))', // 向上偏移，使底部对齐到 @ 符号位置，并留出 8px 间距
      }}
      ref={listRef}
    >
      <List
        dataSource={filteredDocs}
        renderItem={(doc, index) => (
          <List.Item
            data-index={index}
            style={{
              padding: '8px 12px',
              cursor: 'pointer',
              backgroundColor: index === selectedIndex ? '#e6f7ff' : 'transparent',
              transition: 'background-color 0.2s',
            }}
            onMouseEnter={() => setSelectedIndex(index)}
            onClick={() => onSelect(doc)}
          >
            <List.Item.Meta
              avatar={<FileTextOutlined style={{ fontSize: '16px', color: '#1890ff' }} />}
              title={
                <Text ellipsis style={{ display: 'block' }}>
                  {doc.name}
                </Text>
              }
            />
          </List.Item>
        )}
      />
    </div>
  );
};

export default DocumentMention;

