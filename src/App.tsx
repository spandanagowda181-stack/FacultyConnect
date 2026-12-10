import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginPage } from './components/LoginPage';
import { StudentDashboard } from './dashboards/StudentDashboard';
import { FacultyDashboard } from './dashboards/FacultyDashboard';
import { HodDashboard } from './dashboards/HodDashboard';
import { PrincipalDashboard } from './dashboards/PrincipalDashboard';

const RoleRouter: React.FC = () => {
  const { currentUser } = useApp();

  if (!currentUser) {
    return <LoginPage />;
  }

  switch (currentUser.role) {
    case 'STUDENT':
      return <StudentDashboard />;
    case 'FACULTY':
      return <FacultyDashboard />;
    case 'HOD':
      return <HodDashboard />;
    case 'PRINCIPAL':
      return <PrincipalDashboard />;
    default:
      return <LoginPage />;
  }
};

export default function App() {
  return (
    <AppProvider>
      <RoleRouter />
    </AppProvider>
  );
}
