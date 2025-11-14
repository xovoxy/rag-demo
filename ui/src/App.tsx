import { Layout, Typography, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { useRef } from 'react';
import DocumentList from './components/DocumentList';
import ChatInterface from './components/ChatInterface';
import type { ChatInterfaceRef } from './components/ChatInterface';
import type { Document } from './types';
import './App.css';

const { Header, Sider, Content } = Layout;
const { Title } = Typography;

function App() {
  const chatInterfaceRef = useRef<ChatInterfaceRef>(null);

  // 处理从文档列表选择文档
  const handleDocumentSelect = (document: Document) => {
    // 调用 ChatInterface 的方法，将文档添加到输入框
    chatInterfaceRef.current?.addDocumentToInput(document);
  };
  return (
    <ConfigProvider locale={zhCN}>
      <Layout style={{ minHeight: '100vh', height: '100vh', overflow: 'hidden' }}>
        {/* 顶部标题栏 */}
        <Header
          style={{
            backgroundColor: '#001529',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: '64px',
            lineHeight: '64px',
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 1000,
          }}
        >
          <Title level={4} style={{ color: '#fff', margin: 0 }}>
            知识库 AI
          </Title>
          <div style={{ color: '#fff', fontSize: '14px' }}>
            © VeriDoc AI
          </div>
        </Header>

        <Layout style={{ marginTop: '64px', height: 'calc(100vh - 64px)' }}>
          {/* 左侧文档区域 */}
          <Sider
            width={320}
            style={{
              backgroundColor: '#ffffff',
              borderRight: '1px solid #f0f0f0',
              overflow: 'hidden',
              boxShadow: '2px 0 8px rgba(0,0,0,0.05)',
            }}
          >
            <DocumentList onDocumentSelect={handleDocumentSelect} />
          </Sider>

          {/* 右侧问答区域 */}
          <Content
            style={{
              backgroundColor: '#fafafa',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <ChatInterface ref={chatInterfaceRef} />
          </Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}

export default App;
