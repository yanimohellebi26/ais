import React from 'react';

import {BrowserRouter as Router, Routes, Route, Navigate} from 'react-router-dom';
import Login from './pages/Authentication/Login';
import Home from './pages/Home/Home';
import Register from './pages/Authentication/Register';
import Dashboard from "./pages/Dashboard/Dashboard";
import {ProtectedRoute} from "./components/ProtectedRoute";
import 'react-toastify/dist/ReactToastify.css';
import {ToastContainer} from "react-toastify";
import { DemoBanner } from "./demo/DemoBanner";
import { IS_DEMO } from "./demo/demoApi";

const App: React.FC = () => {
  return (
    <Router>
        <DemoBanner />
        <ToastContainer
            position="top-right"
            autoClose={3000}
            hideProgressBar={false}
            newestOnTop={false}
            closeOnClick
            rtl={false}
            pauseOnFocusLoss
            draggable
            pauseOnHover
            theme="colored"
        />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={IS_DEMO ? <Navigate to="/login" replace /> : <Register />}/>
        <Route  
            path="/dashboard/*"
            element={
          <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
        }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default App;
