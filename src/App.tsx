import React from 'react';
import { MainLayout } from './components/main/MainLayout';
import './App.css';

export const App: React.FC = () => {
  return (
    <div className="de-agent-app">
      <MainLayout />
    </div>
  );
};

export default App;
