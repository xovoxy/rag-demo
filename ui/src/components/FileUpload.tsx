import { useState } from 'react';
import { Upload, message, Card } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps } from 'antd';
import { uploadFiles } from '../services/api';

const { Dragger } = Upload;

const FileUpload: React.FC = () => {
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);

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

      // 调用上传接口，每次上传单个文件（Ant Design Upload 的 customRequest 会为每个文件调用一次）
      const response = await uploadFiles([file as File]);

      if (response.success) {
        if (onProgress) {
          onProgress({ percent: 100 });
        }
        if (onSuccess) {
          onSuccess(response, file as any);
        }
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

  const handleRemove: UploadProps['onRemove'] = (file) => {
    setFileList((prevList) => prevList.filter((item) => item.uid !== file.uid));
  };

  const props: UploadProps = {
    name: 'files',
    multiple: true,
    fileList,
    onChange: handleChange,
    onRemove: handleRemove,
    customRequest: handleUpload,
    beforeUpload: () => false, // 阻止自动上传，使用 customRequest
  };

  return (
    <Card title="知识库文件上传" style={{ marginBottom: 24 }}>
      <Dragger {...props} disabled={uploading}>
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">点击或拖拽文件到此区域上传</p>
        <p className="ant-upload-hint">
          支持批量上传。可以上传多个文件到知识库。
        </p>
      </Dragger>
    </Card>
  );
};

export default FileUpload;

