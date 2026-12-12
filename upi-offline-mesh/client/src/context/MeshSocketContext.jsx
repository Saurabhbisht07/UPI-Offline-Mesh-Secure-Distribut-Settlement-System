import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import api, { SOCKET_URL } from '../utils/api';
import { useAuth } from './AuthContext';

const MeshSocketContext = createContext(null);

export function MeshSocketProvider({ children }) {
  const { user, refreshUser } = useAuth();
  const [wsConnected, setWsConnected] = useState(false);
  const [devices, setDevices] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [stats, setStats] = useState({});
  const [recipients, setRecipients] = useState([]);
  const [logs, setLogs] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');

  const addLog = useCallback((type, message) => {
    const timeStr = new Date().toLocaleTimeString();
    setLogs((prev) => [{ type, message, timestamp: timeStr }, ...prev].slice(0, 60));
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user) return;
    setDataLoading(true);
    setDataError('');
    try {
      const [meshRes, recRes, txRes, statsRes] = await Promise.all([
        api.get('/api/mesh/state'),
        api.get('/api/users/recipients'),
        api.get('/api/transactions'),
        api.get('/api/stats')
      ]);

      await refreshUser();
      if (meshRes.data) setDevices(meshRes.data.devices || []);
      if (recRes.data?.recipients) setRecipients(recRes.data.recipients);
      if (txRes.data) setTransactions(txRes.data);
      if (statsRes.data) setStats(statsRes.data);
    } catch (err) {
      setDataError(err.response?.data?.error || err.message);
    } finally {
      setDataLoading(false);
    }
  }, [user?.vpa, refreshUser]);

  useEffect(() => {
    if (!user) {
      setWsConnected(false);
      setDevices([]);
      setTransactions([]);
      setStats({});
      setRecipients([]);
      setLogs([]);
      return;
    }

    refreshAll();

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true
    });

    socket.on('connect', () => {
      setWsConnected(true);
      addLog('info', 'Connected to authenticated real-time stream.');
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    socket.on('payment:injected', (data) => {
      addLog('injected', `Signed payment ₹${data.amount} injected into node ${data.startDevice} (${data.senderVpa} -> ${data.receiverVpa}).`);
      refreshAll();
    });

    socket.on('gossip:round', (data) => {
      addLog('gossip', `Simulated mesh gossip round: ${data.transfers} packet transfer(s).`);
      refreshAll();
    });

    socket.on('bridge:flush', (data) => {
      addLog('info', `Simulated bridge uploaded ${data.uploadsAttempted} packet(s) to server.`);
      refreshAll();
    });

    socket.on('packet:ingested', (data) => {
      const type =
        data.outcome === 'SETTLED' ? 'settled' : data.outcome === 'DUPLICATE_DROPPED' ? 'duplicate' : 'invalid';
      addLog(type, `Server ingestion outcome: ${data.outcome}${data.reason ? ` (${data.reason})` : ''}`);
      refreshAll();
    });

    socket.on('mesh:reset', () => {
      addLog('info', 'Simulated mesh & idempotency cache reset.');
      refreshAll();
    });

    socket.on('demo:tamper', (data) => {
      addLog('tamper', `Tamper test rejected: ${data.result?.reason || 'decryption_failed'}`);
      refreshAll();
    });

    socket.on('demo:replay', (data) => {
      addLog('duplicate', `Replay test dropped: ${data.replayIngest?.outcome || 'DUPLICATE_DROPPED'}`);
      refreshAll();
    });

    socket.on('demo:concurrent', (data) => {
      addLog('settled', `3-Bridge test: ${data.settledCount} settled, ${data.duplicateCount} duplicate(s) dropped.`);
      refreshAll();
    });

    return () => socket.disconnect();
  }, [user?.vpa, refreshAll, addLog]);

  return (
    <MeshSocketContext.Provider
      value={{
        wsConnected,
        devices,
        transactions,
        stats,
        recipients,
        logs,
        dataLoading,
        dataError,
        refreshAll,
        addLog
      }}
    >
      {children}
    </MeshSocketContext.Provider>
  );
}

export function useMeshSocket() {
  const ctx = useContext(MeshSocketContext);
  if (!ctx) throw new Error('useMeshSocket must be used inside MeshSocketProvider');
  return ctx;
}
