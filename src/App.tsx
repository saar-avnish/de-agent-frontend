import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { DbtInitModal } from './components/DbtInitModal';
import { PlanStudioPage } from './pages/PlanStudioPage';
import { GateMonitorPage } from './pages/GateMonitorPage';
import { PlannerContract, ExecutionReport, RuntimeConfig } from './types';
import { apiClient } from './services/api';

const INITIAL_PLANNER: PlannerContract = {
  project_name: 'enterprise_dw',
  warehouse: 'duckdb',
  domain: 'core',
  sources: [],
  models: [],
};

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<'studio' | 'monitor'>('studio');
  const [planner, setPlanner] = useState<PlannerContract>(INITIAL_PLANNER);
  const [executionReport, setExecutionReport] = useState<ExecutionReport | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [isDbtModalOpen, setIsDbtModalOpen] = useState(false);

  // Sync latest execution and runtime config on load from backend server state
  useEffect(() => {
    apiClient.getLatestExecution()
      .then((report) => setExecutionReport(report))
      .catch(() => {});

    apiClient.getRuntimeConfig()
      .then((cfg) => setRuntimeConfig(cfg))
      .catch(() => {});
  }, []);

  const handleExecute = (report: ExecutionReport) => {
    setExecutionReport(report);
    setActivePage('monitor');
  };

  const handleRuntimeUpdated = (newConfig: RuntimeConfig) => {
    setRuntimeConfig(newConfig);
    setPlanner((prev) => ({
      ...prev,
      warehouse: newConfig.warehouse,
      project_name: newConfig.project_name,
    }));
  };

  return (
    <div className={`app-container ${activePage === 'monitor' ? 'app-container--locked' : ''}`}>
      <Navbar
        activePage={activePage}
        setActivePage={setActivePage}
        runtimeConfig={runtimeConfig}
        onOpenDbtInit={() => setIsDbtModalOpen(true)}
      />

      {activePage === 'studio' && (
        <PlanStudioPage
          planner={planner}
          setPlanner={setPlanner}
          onExecute={handleExecute}
        />
      )}

      {activePage === 'monitor' && (
        <GateMonitorPage
          report={executionReport}
          setReport={setExecutionReport}
          onBackToStudio={() => setActivePage('studio')}
        />
      )}

      <DbtInitModal
        isOpen={isDbtModalOpen}
        onClose={() => setIsDbtModalOpen(false)}
        onRuntimeUpdated={handleRuntimeUpdated}
      />
    </div>
  );
};
