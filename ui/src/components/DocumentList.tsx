import { useState, useEffect } from 'react';
import { List, Button, Typography, Empty, Upload, message, Spin } from 'antd';
import { FileTextOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps } from 'antd';
import { uploadFiles, getDocuments, deleteDocument } from '../services/api';
import type { Document } from '../types';

const { Title, Text } = Typography;

interface DocumentListProps {
  onDocumentSelect?: (document: Document) => void;
}

const DocumentList: React.FC<DocumentListProps> = ({ onDocumentSelect }) => {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);

  // 从后端加载文档列表
  const loadDocuments = async () => {
    setLoading(true);
    try {
      const response = await getDocuments();
      if (response.success) {
        setDocuments(response.documents);
      } else {
        message.error('获取文档列表失败');
      }
    } catch (error: any) {
      console.error('Failed to load documents:', error);
      message.error('获取文档列表失败');
    } finally {
      setLoading(false);
    }
  };

  // 初始加载文档列表
  useEffect(() => {
    loadDocuments();
  }, []);

  const handleUpload: UploadProps['customRequest'] = async (options) => {
    const { file, onSuccess, onError, onProgress } = options;
    
    console.log('handleUpload called with file:', file);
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

      console.log('Calling uploadFiles API...');
      // 调用上传接口
      const response = await uploadFiles([file as File]);
      console.log('Upload response:', response);

      if (response.success) {
        if (onProgress) {
          onProgress({ percent: 100 });
        }
        if (onSuccess) {
          onSuccess(response, file as any);
        }

        message.success(`文件 "${(file as File).name}" 上传成功`);
        // 重新加载文档列表
        await loadDocuments();
      } else {
        throw new Error(response.message || '上传失败');
      }
    } catch (error: any) {
      console.error('Upload error:', error);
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

  const handleRemove = async (doc: Document) => {
    try {
      // 调用后端API删除文档
      const response = await deleteDocument(doc.name);
      
      if (response.success) {
        message.success(response.message || '文档已删除');
        // 重新加载文档列表以确保同步
        await loadDocuments();
      } else {
        message.error(response.message || '删除文档失败');
      }
    } catch (error: any) {
      console.error('Failed to delete document:', error);
      message.error(`删除文档失败: ${error.response?.data?.message || error.message || '未知错误'}`);
    }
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
    // 移除 beforeUpload，让 customRequest 正常工作
    // 当设置了 customRequest 时，会自动使用自定义上传逻辑
    showUploadList: false,
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '20px', borderBottom: '1px solid #f0f0f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <Title level={4} style={{ margin: 0 }}>
            知识库文档
          </Title>
          <Button
            type="text"
            icon={<ReloadOutlined />}
            onClick={loadDocuments}
            loading={loading}
            size="small"
          >
            刷新
          </Button>
        </div>
        <Upload {...uploadProps}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            block
            loading={uploading}
          >
            上传文档
          </Button>
        </Upload>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px' }}>
            <Spin size="large" />
          </div>
        ) : documents.length === 0 ? (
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

