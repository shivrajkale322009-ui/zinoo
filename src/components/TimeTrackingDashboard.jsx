import React, { useEffect, useState, useMemo } from 'react';
import { collection, query, where, orderBy, onSnapshot, getDocs } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import {
  Clock,
  Users,
  Activity,
  TrendingUp,
  BarChart3,
  Calendar,
  Filter,
  ChevronDown
} from 'lucide-react';
import './timeTrackingDashboard.css';

const SCREEN_LABELS = {
  'buyer_home': 'Buyer Home',
  'buyer_map': 'Property Map',
  'buyer_saved': 'Saved Properties',
  'buyer_support': 'Support',
  'property_details': 'Property Details',
  'seller_dashboard': 'Seller Dashboard',
  'admin_panel': 'Admin Dashboard',
  'admin_leads_crm': 'Lead CRM',
  'admin_properties': 'Property Management',
  'admin_sellers': 'Seller Management',
  'admin_buyers': 'Buyer Management',
  'admin_weekly_outcomes': 'Weekly Outcomes',
  'unknown': 'Unknown'
};

function formatDuration(ms) {
  if (!ms || ms === 0) return '0m';
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  } else if (minutes > 0) {
    return `${minutes}m`;
  } else {
    return `${seconds}s`;
  }
}

function formatDate(timestamp) {
  if (!timestamp) return '—';
  const date = timestamp?.toDate?.() || (timestamp ? new Date(timestamp) : null);
  return date && !Number.isNaN(date.valueOf())
    ? date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
}

export default function TimeTrackingDashboard({ user }) {
  const [trackingData, setTrackingData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterPeriod, setFilterPeriod] = useState('today');
  const [filterScreen, setFilterScreen] = useState('all');
  const [filterPlatform, setFilterPlatform] = useState('all');

  useEffect(() => {
    setLoading(true);
    const q = query(
      collection(db, 'userTimeTracking'),
      orderBy('timestamp', 'desc')
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setTrackingData(data);
      setLoading(false);
    }, (error) => {
      console.error('Error loading time tracking data:', error);
      setLoading(false);
    });
    
    return unsubscribe;
  }, []);

  const filteredData = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const monthAgo = new Date(today);
    monthAgo.setDate(monthAgo.getDate() - 30);

    return trackingData.filter((item) => {
      const itemDate = item.timestamp?.toDate?.() || new Date(item.timestamp);
      
      // Period filter
      if (filterPeriod === 'today' && itemDate < today) return false;
      if (filterPeriod === 'yesterday' && (itemDate < yesterday || itemDate >= today)) return false;
      if (filterPeriod === 'week' && itemDate < weekAgo) return false;
      if (filterPeriod === 'month' && itemDate < monthAgo) return false;
      
      // Screen filter
      if (filterScreen !== 'all' && item.screenName !== filterScreen) return false;
      
      // Platform filter
      if (filterPlatform !== 'all' && item.platform !== filterPlatform) return false;
      
      return true;
    });
  }, [trackingData, filterPeriod, filterScreen, filterPlatform]);

  const summary = useMemo(() => {
    const uniqueUsers = new Set(filteredData.map((item) => item.userId));
    const screenTimes = {};
    const platformTimes = { web: 0, android: 0 };
    let totalDuration = 0;

    filteredData.forEach((item) => {
      if (item.durationMs) {
        totalDuration += item.durationMs;
        
        if (item.screenName) {
          screenTimes[item.screenName] = (screenTimes[item.screenName] || 0) + item.durationMs;
        }
        
        if (item.platform) {
          platformTimes[item.platform] = (platformTimes[item.platform] || 0) + item.durationMs;
        }
      }
    });

    const sortedScreens = Object.entries(screenTimes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([screen, duration]) => ({
        screen: SCREEN_LABELS[screen] || screen,
        duration,
        percentage: totalDuration > 0 ? Math.round((duration / totalDuration) * 100) : 0
      }));

    return {
      totalUsers: uniqueUsers.size,
      totalEvents: filteredData.length,
      totalDuration,
      totalDurationFormatted: formatDuration(totalDuration),
      avgSessionDuration: filteredData.length > 0 ? formatDuration(totalDuration / filteredData.length) : '0m',
      topScreens: sortedScreens,
      platformBreakdown: platformTimes
    };
  }, [filteredData]);

  const uniqueScreens = useMemo(() => {
    const screens = new Set(trackingData.map((item) => item.screenName));
    return Array.from(screens).sort();
  }, [trackingData]);

  if (loading) {
    return <div className="time-tracking-dashboard loading">Loading time tracking data...</div>;
  }

  return (
    <div className="time-tracking-dashboard">
      <div className="dashboard-header">
        <div className="dashboard-title">
          <Activity size={24} />
          <div>
            <h2>User Time Tracking</h2>
            <p>Monitor user engagement and screen time across the app</p>
          </div>
        </div>
      </div>

      <div className="dashboard-filters">
        <label className="filter-group">
          <Filter size={16} />
          <select value={filterPeriod} onChange={(e) => setFilterPeriod(e.target.value)}>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="week">Last 7 Days</option>
            <option value="month">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
        </label>
        <label className="filter-group">
          <BarChart3 size={16} />
          <select value={filterScreen} onChange={(e) => setFilterScreen(e.target.value)}>
            <option value="all">All Screens</option>
            {uniqueScreens.map((screen) => (
              <option key={screen} value={screen}>{SCREEN_LABELS[screen] || screen}</option>
            ))}
          </select>
        </label>
        <label className="filter-group">
          <span>Platform:</span>
          <select value={filterPlatform} onChange={(e) => setFilterPlatform(e.target.value)}>
            <option value="all">All Platforms</option>
            <option value="web">Web</option>
            <option value="android">Android</option>
          </select>
        </label>
      </div>

      <div className="summary-cards">
        <div className="summary-card">
          <Users size={20} />
          <div>
            <span className="summary-label">Unique Users</span>
            <strong className="summary-value">{summary.totalUsers}</strong>
          </div>
        </div>
        <div className="summary-card">
          <Activity size={20} />
          <div>
            <span className="summary-label">Total Events</span>
            <strong className="summary-value">{summary.totalEvents}</strong>
          </div>
        </div>
        <div className="summary-card">
          <Clock size={20} />
          <div>
            <span className="summary-label">Total Time</span>
            <strong className="summary-value">{summary.totalDurationFormatted}</strong>
          </div>
        </div>
        <div className="summary-card">
          <TrendingUp size={20} />
          <div>
            <span className="summary-label">Avg Session</span>
            <strong className="summary-value">{summary.avgSessionDuration}</strong>
          </div>
        </div>
      </div>

      <div className="dashboard-sections">
        <div className="dashboard-section">
          <h3>Top Screens by Time</h3>
          <div className="top-screens-list">
            {summary.topScreens.length === 0 ? (
              <p className="empty-state">No data available for selected filters</p>
            ) : (
              summary.topScreens.map(({ screen, duration, percentage }) => (
                <div key={screen} className="top-screen-item">
                  <div className="screen-info">
                    <strong>{screen}</strong>
                    <span>{formatDuration(duration)}</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${percentage}%` }} />
                    <span>{percentage}%</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="dashboard-section">
          <h3>Platform Breakdown</h3>
          <div className="platform-breakdown">
            <div className="platform-item">
              <span>Web</span>
              <strong>{formatDuration(summary.platformBreakdown.web)}</strong>
            </div>
            <div className="platform-item">
              <span>Android</span>
              <strong>{formatDuration(summary.platformBreakdown.android)}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-section full-width">
        <h3>Recent Activity</h3>
        <div className="activity-table">
          <table>
            <thead>
              <tr>
                <th>Screen</th>
                <th>Duration</th>
                <th>Platform</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan="4" className="empty-state">No activity recorded</td>
                </tr>
              ) : (
                filteredData.slice(0, 20).map((item) => (
                  <tr key={item.id}>
                    <td>{SCREEN_LABELS[item.screenName] || item.screenName}</td>
                    <td>{formatDuration(item.durationMs)}</td>
                    <td>
                      <span className={`platform-badge ${item.platform}`}>
                        {item.platform || 'unknown'}
                      </span>
                    </td>
                    <td>{formatDate(item.timestamp)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
