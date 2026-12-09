import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider, RequireAuth } from "./auth.jsx";
import { ConfirmProvider } from "./components/ConfirmDialog.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import NetworkBanner from "./components/NetworkBanner.jsx";
import { ToastProvider } from "./components/Toast.jsx";
import { LanguageProvider } from "./i18n.jsx";
import HomePage from "./pages/HomePage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import SessionPage from "./pages/SessionPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <LanguageProvider>
          <ToastProvider>
            <ConfirmProvider>
              <AuthProvider>
                <NetworkBanner />
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route element={<RequireAuth />}>
                    <Route element={<App />}>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/sessions/:sessionId" element={<SessionPage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      {/* pages removed in the redesign: send old links home */}
                      <Route path="/reports" element={<Navigate to="/" replace />} />
                      <Route path="/comparisons" element={<Navigate to="/" replace />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Route>
                  </Route>
                </Routes>
              </AuthProvider>
            </ConfirmProvider>
          </ToastProvider>
        </LanguageProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
);
