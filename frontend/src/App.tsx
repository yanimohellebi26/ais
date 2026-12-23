import React, { Suspense, lazy } from 'react';

import {BrowserRouter as Router, Routes, Route, Navigate} from 'react-router-dom';
import Login from './pages/Authentication/Login';
import Home from './pages/Home/Home';
import Register from './pages/Authentication/Register';
import {ProtectedRoute} from "./components/ProtectedRoute";
import 'react-toastify/dist/ReactToastify.css';
import {ToastContainer} from "react-toastify";
import { VisitorExit } from "./demo/DemoBanner";
import { IS_DEMO } from "./demo/demoApi";

const Dashboard = lazy(() => import("./pages/Dashboard/Dashboard"));

const App: React.FC = () => {
  return (
    <Router>
        <VisitorExit />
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
            theme="light"
        />
      <Routes>
        <Route path="/" element={<Home />} />
        {/* La démo n'a pas de comptes : l'accueil y porte déjà le bouton visiteur. */}
        <Route path="/login" element={IS_DEMO ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/register" element={IS_DEMO ? <Navigate to="/" replace /> : <Register />}/>
        <Route  
            path="/dashboard/*"
            element={
          <ProtectedRoute>
              <Suspense fallback={<div className="shell" />}><Dashboard /></Suspense>
            </ProtectedRoute>
        }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default App;
