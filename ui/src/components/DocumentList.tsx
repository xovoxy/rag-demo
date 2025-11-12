import { useState, useEffect } from 'react';
import { List, Button, Typography, Empty, Upload, message } from 'antd';
import { FileTextOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps } from 'antd';
import { uploadFiles } from '../services/api';
import type { Document } from '../types';

const { Title, Text } = Typography;
const { Dragger } = Upload;

interface DocumentListProps {
  onDocumentSelect?: (document: Document) => void;
}

const DocumentList: React.FC<DocumentListProps> = ({ onDocumentSelect }) => {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);

  // 从 localStorage 加载文档列表
  useEffect(() => {
    const savedDocs = localStorage.getItem('documents');
    if (savedDocs) {
      try {
        setDocuments(JSON.parse(savedDocs));
      } catch (e) {
        console.error('Failed to load documents:', e);
      }
    }
  }, []);

  // 保存文档列表到 localStorage
  const saveDocuments = (docs: Document[]) => {
    setDocuments(docs);
    localStorage.setItem('documents', JSON.stringify(docs));
  };

  const handleUpload: UploadProps['customRequest'] = async (options) => {
    const { file, onSuccess, onError, onProgress } = options;
    
    setUploading(true);
    
    try {
      // 模拟上传进度
      if (onProgress) {
        let progress = 0;
        const interval = setInterval(() => {
          progress += 10;
          if (progress <= 90) {
            onProgress({ percent: progress });
          } else {
            clearInterval(interval);
          }
        }, 200);
      }

      // 调用上传接口
      const response = await uploadFiles([file as File]);

      if (response.success) {
        if (onProgress) {
          onProgress({ percent: 100 });
        }
        if (onSuccess) {
          onSuccess(response, file as any);
        }

        // 添加到文档列表
        const newDoc: Document = {
          id: response.fileIds?.[0] || Date.now().toString(),
          name: (file as File).name,
          uploadTime: Date.now(),
          size: (file as File).size,
          fileId: response.fileIds?.[0],
        };
        saveDocuments([...documents, newDoc]);
        message.success(`文件 "${(file as File).name}" 上传成功`);
      } else {
        throw new Error(response.message || '上传失败');
      }
    } catch (error: any) {
      if (onError) {
        onError(error);
      }
      message.error(`文件 "${(file as File).name}" 上传失败: ${error.message || '未知错误'}`);
    } finally {
      setUploading(false);
    }
  };

  const handleChange: UploadProps['onChange'] = (info) => {
    setFileList(info.fileList);
  };

  const handleRemove = (doc: Document) => {
    const newDocs = documents.filter((d) => d.id !== doc.id);
    saveDocuments(newDocs);
    message.success('文档已删除');
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatSize = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const uploadProps: UploadProps = {
    name: 'files',
    multiple: true,
    fileList,
    onChange: handleChange,
    customRequest: handleUpload,
    beforeUpload: () => false,
    showUploadList: false,
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '20px', borderBottom: '1px solid #f0f0f0' }}>
        <Title level={4} style={{ margin: 0, marginBottom: '16px' }}>
          知识库文档
        </Title>
        <Upload {...uploadProps}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            block
            loading={uploading}
            style={{ marginBottom: '12px' }}
          >
            上传文档
          </Button>
        </Upload>
        <Dragger {...uploadProps} style={{ padding: '20px' }}>
          <p className="ant-upload-drag-icon">
            <UploadOutlined style={{ fontSize: '24px', color: '#1890ff' }} />
          </p>
          <p className="ant-upload-text" style={{ fontSize: '12px', margin: '4px 0' }}>
            拖拽文件到此处上传
          </p>
        </Dragger>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px' }}>
        {documents.length === 0 ? (
          <Empty
            description="暂无文档"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ marginTop: '40px' }}
          />
        ) : (
          <List
            dataSource={documents}
            renderItem={(doc) => (
              <List.Item
                style={{
                  padding: '12px',
                  cursor: 'pointer',
                  borderRadius: '8px',
                  marginBottom: '8px',
                  border: '1px solid #f0f0f0',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#f5f5f5';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
                onClick={() => onDocumentSelect?.(doc)}
                actions={[
                  <Button
                    type="text"
                    danger
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemove(doc);
                    }}
                  >
                    删除
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  avatar={<FileTextOutlined style={{ fontSize: '20px', color: '#1890ff' }} />}
                  title={
                    <Text ellipsis style={{ display: 'block', maxWidth: '200px' }}>
                      {doc.name}
                    </Text>
                  }
                  description={
                    <div>
                      <Text type="secondary" style={{ fontSize: '12px' }}>
                        {formatDate(doc.uploadTime)}
                      </Text>
                      {doc.size && (
                        <Text type="secondary" style={{ fontSize: '12px', marginLeft: '8px' }}>
                          {formatSize(doc.size)}
                        </Text>
                      )}
                    </div>
                  }
                />
              </List.Item>
            )}
          />
        )}
      </div>
    </div>
  );
};

export default DocumentList;

