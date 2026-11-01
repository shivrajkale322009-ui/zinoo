import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Plus,
  Search,
  Filter,
  ChevronDown,
  Eye,
  Download
} from 'lucide-react';
import { collection, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../../firebaseConfig';
import {
  DEAL_STATUSES,
  COMMISSION_STATUSES,
  formatDealValue,
  getDealStatusObj,
  getCommissionStatusObj,
  getDealDeskMetrics
} from '../../utils/dealDeskModel';
import SearchBar from '../ui/SearchBar';

const formatIndianDate = (value) => {
  if (!value) return '—';
  const date = value?.toDate?.() || (value ? new Date(value) : null);
  return date && !Number.isNaN(date.valueOf())
    ? date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
};

const PAGE_SIZE = 20;

export default function DealManagementWorkspace({ user, onSuccess, onError }) {
  const [deals, setDeals] = useState([]);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [showDetail, setShowDetail] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = onSnapshot(
      query(collection(db, 'deals'), orderBy('createdAt', 'desc'), limit(100)),
      (snapshot) => {
        setDeals(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
        setLoading(false);
      },
      (error) => {
        onError('Failed to load deals: ' + error.message);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [onError]);

  const filteredDeals = useMemo(() => {
    return deals.filter((deal) => {
      const matchesSearch = !searchQuery || 
        deal.dealNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        deal.buyerName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        deal.projectName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        deal.developerName?.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesStatus = statusFilter === 'All' || deal.status === statusFilter;
      
      return matchesSearch && matchesStatus;
    });
  }, [deals, searchQuery, statusFilter]);

  const metrics = useMemo(() => getDealDeskMetrics(deals), [deals]);

  const paginatedDeals = filteredDeals.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const totalPages = Math.ceil(filteredDeals.length / PAGE_SIZE) || 1;

  const handleViewDeal = (deal) => {
    setSelectedDeal(deal);
    setShowDetail(true);
  };

  if (loading) {
    return (
      <div className="admin-panel-section">
        <div className="admin-loading-state">Loading deals...</div>
      </div>
    );
  }

  if (showDetail && selectedDeal) {
    // In Phase 1, we'll show a simple detail view
    // Phase 2 will have a full DealDetailWorkspace component
    return (
      <div className="admin-panel-section">
        <button
          type="button"
          className="finance-button secondary"
          onClick={() => setShowDetail(false)}
        >
          ← Back to Deals
        </button>
        <div className="admin-panel-stack" style={{ marginTop: '16px' }}>
          <div className="admin-panel-section">
            <h2>{selectedDeal.dealNumber}</h2>
            <div style={{ marginTop: '16px' }}>
              <p><strong>Buyer:</strong> {selectedDeal.buyerName}</p>
              <p><strong>Project:</strong> {selectedDeal.projectName}</p>
              <p><strong>Developer:</strong> {selectedDeal.developerName}</p>
              <p><strong>Deal Value:</strong> {formatDealValue(selectedDeal.finalDealValue)}</p>
              <p><strong>Status:</strong> {selectedDeal.status}</p>
              <p><strong>Commission Status:</strong> {selectedDeal.commissionStatus}</p>
              {selectedDeal.commissionAmount && (
                <p><strong>Commission:</strong> {formatDealValue(selectedDeal.commissionAmount)}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-panel-section">
      <div style={{ marginBottom: '24px' }}>
        <h1>Deal Management</h1>
        <p style={{ color: 'var(--ds-text-secondary)' }}>
          Track property deals, commissions, and payment status.
        </p>
      </div>

      {/* Metrics */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
        gap: '16px', 
        marginBottom: '24px' 
      }}>
        <div style={{ 
          padding: '16px', 
          border: '1px solid var(--ds-border)', 
          borderRadius: 'var(--ds-radius)' 
        }}>
          <div style={{ fontSize: '14px', color: 'var(--ds-text-secondary)' }}>Total Deals</div>
          <div style={{ fontSize: '24px', fontWeight: '700', marginTop: '8px' }}>
            {metrics.totalDeals}
          </div>
        </div>
        <div style={{ 
          padding: '16px', 
          border: '1px solid var(--ds-border)', 
          borderRadius: 'var(--ds-radius)' 
        }}>
          <div style={{ fontSize: '14px', color: 'var(--ds-text-secondary)' }}>This Month</div>
          <div style={{ fontSize: '24px', fontWeight: '700', marginTop: '8px' }}>
            {metrics.dealsThisMonth}
          </div>
        </div>
        <div style={{ 
          padding: '16px', 
          border: '1px solid var(--ds-border)', 
          borderRadius: 'var(--ds-radius)' 
        }}>
          <div style={{ fontSize: '14px', color: 'var(--ds-text-secondary)' }}>Total Value</div>
          <div style={{ fontSize: '24px', fontWeight: '700', marginTop: '8px' }}>
            {formatDealValue(metrics.totalTransactionValue)}
          </div>
        </div>
        <div style={{ 
          padding: '16px', 
          border: '1px solid var(--ds-border)', 
          borderRadius: 'var(--ds-radius)' 
        }}>
          <div style={{ fontSize: '14px', color: 'var(--ds-text-secondary)' }}>Commission Outstanding</div>
          <div style={{ fontSize: '24px', fontWeight: '700', marginTop: '8px' }}>
            {formatDealValue(metrics.totalCommissionOutstanding)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ 
        display: 'flex', 
        gap: '12px', 
        marginBottom: '16px', 
        flexWrap: 'wrap' 
      }}>
        <SearchBar 
          value={searchQuery} 
          onChange={setSearchQuery} 
          placeholder="Search deals..." 
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: 'var(--ds-radius-small)',
            border: '1px solid var(--ds-border)',
            fontSize: '14px'
          }}
        >
          <option value="All">All Statuses</option>
          {DEAL_STATUSES.map((status) => (
            <option key={status.key} value={status.key}>{status.label}</option>
          ))}
        </select>
      </div>

      {/* Deals Table */}
      {filteredDeals.length === 0 ? (
        <div style={{ 
          textAlign: 'center', 
          padding: '48px', 
          border: '1px solid var(--ds-border)', 
          borderRadius: 'var(--ds-radius)' 
        }}>
          <Building2 size={48} style={{ color: 'var(--ds-text-disabled)', marginBottom: '16px' }} />
          <h3>No deals found</h3>
          <p style={{ color: 'var(--ds-text-secondary)' }}>
            {searchQuery || statusFilter !== 'All' 
              ? 'Try adjusting your filters' 
              : 'Convert leads from the CRM to create deals'}
          </p>
        </div>
      ) : (
        <>
          <div style={{ 
            overflowX: 'auto', 
            border: '1px solid var(--ds-border)', 
            borderRadius: 'var(--ds-radius)' 
          }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--ds-border)' }}>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'left', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Deal #</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'left', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Buyer</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'left', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Project</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'left', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Developer</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'right', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Deal Value</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'left', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Status</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'left', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Commission</th>
                  <th style={{ 
                    padding: '12px', 
                    textAlign: 'center', 
                    fontSize: '13px', 
                    fontWeight: '600',
                    color: 'var(--ds-text-secondary)' 
                  }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedDeals.map((deal) => {
                  const statusObj = getDealStatusObj(deal.status);
                  const commissionObj = getCommissionStatusObj(deal.commissionStatus);
                  
                  return (
                    <tr 
                      key={deal.id} 
                      style={{ 
                        borderBottom: '1px solid var(--ds-border)', 
                        cursor: 'pointer' 
                      }}
                      onClick={() => handleViewDeal(deal)}
                    >
                      <td style={{ padding: '12px', fontSize: '14px' }}>
                        {deal.dealNumber}
                      </td>
                      <td style={{ padding: '12px', fontSize: '14px' }}>
                        <div>{deal.buyerName}</div>
                        <small style={{ color: 'var(--ds-text-secondary)' }}>{deal.buyerPhone}</small>
                      </td>
                      <td style={{ padding: '12px', fontSize: '14px' }}>
                        {deal.projectName}
                      </td>
                      <td style={{ padding: '12px', fontSize: '14px' }}>
                        {deal.developerName}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: '14px' }}>
                        {formatDealValue(deal.finalDealValue)}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '4px 8px',
                          borderRadius: 'var(--ds-radius-small)',
                          fontSize: '12px',
                          fontWeight: '500',
                          backgroundColor: statusObj.bg,
                          color: statusObj.text,
                          border: `1px solid ${statusObj.border}`
                        }}>
                          {statusObj.label}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ fontSize: '13px' }}>
                          {deal.commissionAmount ? formatDealValue(deal.commissionAmount) : '—'}
                        </div>
                        <span style={{
                          padding: '2px 6px',
                          borderRadius: 'var(--ds-radius-small)',
                          fontSize: '11px',
                          backgroundColor: commissionObj.bg,
                          color: commissionObj.text,
                          border: `1px solid ${commissionObj.border}`
                        }}>
                          {commissionObj.label}
                        </span>
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewDeal(deal);
                          }}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 'var(--ds-radius-small)',
                            border: '1px solid var(--ds-border)',
                            backgroundColor: 'var(--ds-white)',
                            fontSize: '13px',
                            cursor: 'pointer'
                          }}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ 
              display: 'flex', 
              justifyContent: 'center', 
              alignItems: 'center', 
              gap: '12px', 
              marginTop: '16px' 
            }}>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-border)',
                  backgroundColor: 'var(--ds-white)',
                  cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                  opacity: currentPage === 1 ? 0.5 : 1
                }}
              >
                Previous
              </button>
              <span style={{ fontSize: '14px' }}>
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-border)',
                  backgroundColor: 'var(--ds-white)',
                  cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
                  opacity: currentPage === totalPages ? 0.5 : 1
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
