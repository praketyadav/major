import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layout, Table, Modal, Button, Tag, Space, Menu, message,
  Tooltip, ConfigProvider, Checkbox, Input,
} from 'antd';
import {
  FileTextOutlined, SafetyCertificateOutlined, LogoutOutlined,
  SettingOutlined, ReloadOutlined, SearchOutlined,
  CheckCircleOutlined, ClockCircleOutlined, PlayCircleOutlined,
  LockOutlined, WarningOutlined, FullscreenOutlined,
  SyncOutlined, BookOutlined,
} from '@ant-design/icons';
import { useAuth } from '../../auth/AuthContext';
import NotificationBell from '../../components/NotificationBell';
import examService from '../../api/examService';

const { Header, Sider, Content } = Layout;

// ═══════════════════════════════════════════════════════════════════
// DESIGN SYSTEM — DARK THEME TOKENS (aligned with Company/College)
// ═══════════════════════════════════════════════════════════════════
const theme = {
  bg:             '#09090B',
  surface:        '#09090B',
  surfaceElevated:'#121216',
  surfaceHover:   '#18181B',
  border:         '#27272A',
  borderLight:    'rgba(255,255,255,0.06)',
  primary:        '#3B82F6',
  primaryHover:   '#2563EB',
  primaryGlow:    'rgba(30, 58, 138, 0.5)',
  accent:         '#10B981',
  danger:         '#EF4444',
  warning:        '#F59E0B',
  textPrimary:    '#FAFAFA',
  textSecondary:  '#A1A1AA',
  textMuted:      '#71717A',
  radius:         '6px',
  radiusLg:       '8px',
  radiusXl:       '12px',
  transition:     'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
  font:           "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const SECTIONS = {
  ASSESSMENTS: 'ASSESSMENTS',
  GUIDELINES:  'GUIDELINES',
};

const sectionMeta = {
  [SECTIONS.ASSESSMENTS]: {
    icon: <FileTextOutlined />,
    label: 'My Assessments',
    desc: 'Enrolled placement drives and active test rounds',
  },
  [SECTIONS.GUIDELINES]: {
    icon: <SafetyCertificateOutlined />,
    label: 'Exam Guidelines',
    desc: 'Proctoring rules, fullscreen lock, and recovery policy',
  },
};

const btnPrimary = {
  background: '#2F80ED',
  borderColor: '#2F80ED',
  color: '#fff',
  fontWeight: 600,
  borderRadius: theme.radius,
  height: 36,
  padding: '0 16px',
  boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
  transition: theme.transition,
};

const btnAmber = {
  background: 'rgba(245, 158, 11, 0.14)',
  borderColor: 'rgba(245, 158, 11, 0.45)',
  color: '#FBBF24',
  fontWeight: 600,
  borderRadius: theme.radius,
  height: 36,
  padding: '0 16px',
  transition: theme.transition,
};

const btnGhost = {
  background: theme.surfaceElevated,
  borderColor: theme.border,
  color: theme.textSecondary,
  fontWeight: 500,
  borderRadius: theme.radius,
  height: 36,
  transition: theme.transition,
};

const sectionHeader = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 24,
  flexWrap: 'wrap',
  gap: 12,
};

const pageTitle = {
  color: theme.textPrimary,
  margin: 0,
  fontSize: 22,
  fontWeight: 700,
  letterSpacing: '-0.02em',
};

const sectionSubtext = {
  color: theme.textMuted,
  fontSize: 13,
  marginTop: 2,
};

const modalStyles = {
  mask: { background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)' },
};

// ═══════════════════════════════════════════════════════════════════
// METRIC CARD — Compact flex layout matching Company/College
// ═══════════════════════════════════════════════════════════════════
const MetricCard = ({ title, value, subtitle, icon, color }) => (
  <div style={{
    backgroundColor: '#121216',
    border: '1px solid #27272A',
    borderRadius: 12,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    overflow: 'hidden',
    minWidth: 0,
  }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
      <span style={{
        fontSize: 11, fontWeight: 600, color: '#A1A1AA',
        textTransform: 'uppercase', letterSpacing: '0.06em',
      }}>{title}</span>
      <div style={{
        width: 32, height: 32, borderRadius: 8,
        backgroundColor: color ? `${color}15` : 'rgba(59,130,246,0.08)',
        border: `1px solid ${color ? `${color}30` : 'rgba(59,130,246,0.15)'}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 15, color: color || '#3B82F6',
      }}>
        {icon}
      </div>
    </div>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <span style={{
        fontSize: 32, fontWeight: 800, color: '#FAFAFA',
        lineHeight: 1, letterSpacing: '-0.02em',
        fontFamily: theme.font,
      }}>{value}</span>
      <span style={{ fontSize: 11, color: '#71717A' }}>{subtitle}</span>
    </div>
    <div style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, height: 2,
      background: `linear-gradient(90deg, ${color || '#3B82F6'}, transparent)`,
      opacity: 0.5,
    }} />
  </div>
);

// ═══════════════════════════════════════════════════════════════════
// SECTION 1 — MY ASSESSMENTS
// ═══════════════════════════════════════════════════════════════════
const MyAssessmentsSection = ({ userId }) => {
  const navigate = useNavigate();
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [consentOpen, setConsentOpen] = useState(false);
  const [selectedExam, setSelectedExam] = useState(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const fetchAssessments = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const [enrollRes, sessionRes] = await Promise.all([
        examService.getMyEnrollments(userId),
        examService.getMySessions().catch((err) => {
          console.error('Failed to fetch student sessions:', err);
          return { data: [] };
        }),
      ]);

      const enrollments = Array.isArray(enrollRes.data) ? enrollRes.data : [];
      const sessions = Array.isArray(sessionRes.data) ? sessionRes.data : [];

      const sessionByRound = new Map();
      sessions.forEach((s) => {
        if (s.roundId != null) {
          sessionByRound.set(s.roundId, s);
        }
      });

      const uniqueDriveIds = [...new Set(enrollments.map(e => e.driveId).filter(Boolean))];
      const driveMap = new Map();
      const roundMap = new Map();

      await Promise.allSettled(
        uniqueDriveIds.map(async (driveId) => {
          const [dRes, rRes] = await Promise.all([
            examService.getDriveDetails(driveId).catch((err) => {
              console.error(`Failed to fetch drive ${driveId}:`, err);
              return null;
            }),
            examService.getRoundDetails(driveId).catch((err) => {
              console.error(`Failed to fetch rounds for drive ${driveId}:`, err);
              return null;
            }),
          ]);
          if (dRes?.data) {
            driveMap.set(driveId, dRes.data);
          }
          if (Array.isArray(rRes?.data)) {
            rRes.data.forEach((r) => roundMap.set(r.id, r));
          }
        })
      );

      const enriched = enrollments.map((e) => {
        const drive = driveMap.get(e.driveId);
        const round = roundMap.get(e.roundId);
        const session = sessionByRound.get(e.roundId);

        let effectiveStatus = e.status;
        if (e.status === 'ENROLLED' && session) {
          if (session.status === 'IN_PROGRESS') {
            effectiveStatus = 'IN_PROGRESS';
          } else if (session.status === 'SUBMITTED' || session.status === 'AUTO_SUBMITTED') {
            effectiveStatus = 'COMPLETED';
          }
        }

        return {
          ...e,
          effectiveStatus,
          driveTitle: drive?.title || `Drive #${e.driveId}`,
          roundNumber: round?.roundNumber,
          roundTitle: round?.title || `Round #${e.roundId}`,
          durationMinutes: round?.durationMinutes || 60,
          roundStatus: round?.status || 'ACTIVE',
          session,
        };
      });

      setAssessments(enriched);
    } catch (e) {
      console.error('Failed to load assessments:', e);
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to fetch assessments');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchAssessments();
  }, [fetchAssessments]);

  const openConsentModal = (record) => {
    setSelectedExam(record);
    setConsentChecked(false);
    setConsentOpen(true);
  };

  const handleBeginExam = () => {
    if (!selectedExam || !consentChecked) return;
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    setConsentOpen(false);
    navigate(`/student/exam/${selectedExam.roundId}`, {
      state: {
        driveTitle: selectedExam.driveTitle,
        roundTitle: selectedExam.roundNumber
          ? `Round ${selectedExam.roundNumber}: ${selectedExam.roundTitle}`
          : selectedExam.roundTitle,
        durationMinutes: selectedExam.durationMinutes,
      },
    });
  };

  const filtered = assessments.filter((a) =>
    !filterText
    || (a.driveTitle || '').toLowerCase().includes(filterText.toLowerCase())
    || (a.roundTitle || '').toLowerCase().includes(filterText.toLowerCase())
  );

  const activeCount = assessments.filter(
    (a) => a.effectiveStatus === 'ENROLLED' || a.effectiveStatus === 'IN_PROGRESS'
  ).length;
  const completedCount = assessments.filter(
    (a) => ['COMPLETED', 'ADVANCED', 'ELIMINATED'].includes(a.effectiveStatus)
  ).length;

  const statusTag = (status) => {
    const map = {
      ENROLLED:    { color: 'blue',   label: 'ENROLLED' },
      IN_PROGRESS: { color: 'orange', label: 'IN_PROGRESS' },
      COMPLETED:   { color: 'green',  label: 'COMPLETED' },
      ADVANCED:    { color: 'cyan',   label: 'ADVANCED' },
      ELIMINATED:  { color: 'red',    label: 'ELIMINATED' },
    };
    const cfg = map[status] || { color: 'default', label: status };
    return (
      <Tag color={cfg.color} style={{ borderRadius: 9999, fontSize: 11, fontWeight: 600 }}>
        {cfg.label}
      </Tag>
    );
  };

  const columns = [
    {
      title: 'DRIVE',
      dataIndex: 'driveTitle',
      key: 'driveTitle',
      render: (t, r) => (
        <div>
          <div style={{ color: '#FAFAFA', fontWeight: 600, fontSize: 13 }}>{t}</div>
          <div style={{ color: '#71717A', fontSize: 11 }}>Drive #{r.driveId}</div>
        </div>
      ),
    },
    {
      title: 'ROUND',
      key: 'round',
      render: (_, r) => (
        <span style={{ color: '#FAFAFA', fontWeight: 500, fontSize: 13 }}>
          {r.roundNumber ? `Round ${r.roundNumber}: ${r.roundTitle}` : r.roundTitle}
        </span>
      ),
    },
    {
      title: 'DURATION',
      dataIndex: 'durationMinutes',
      key: 'durationMinutes',
      render: (d) => (
        <span style={{
          color: '#A1A1AA',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 12,
        }}>
          <ClockCircleOutlined style={{ marginRight: 6, color: '#71717A' }} />
          {d} mins
        </span>
      ),
    },
    {
      title: 'STATUS',
      dataIndex: 'effectiveStatus',
      key: 'status',
      render: (s) => statusTag(s),
    },
    {
      title: 'ACTION',
      key: 'action',
      render: (_, r) => {
        if (r.effectiveStatus === 'ENROLLED') {
          return (
            <Button
              style={btnPrimary}
              size="small"
              icon={<PlayCircleOutlined />}
              onClick={() => openConsentModal(r)}
            >
              Start Exam
            </Button>
          );
        }
        if (r.effectiveStatus === 'IN_PROGRESS') {
          return (
            <Button
              style={btnAmber}
              size="small"
              icon={<SyncOutlined />}
              onClick={() => openConsentModal(r)}
            >
              Resume Exam
            </Button>
          );
        }
        return (
          <Button
            disabled
            size="small"
            icon={<CheckCircleOutlined />}
            style={{
              background: '#18181B',
              borderColor: '#27272A',
              color: '#71717A',
              borderRadius: theme.radius,
              fontWeight: 500,
            }}
          >
            Submitted
          </Button>
        );
      },
    },
  ];

  return (
    <>
      <div style={sectionHeader}>
        <div>
          <h2 style={pageTitle}>My Assessments</h2>
          <p style={sectionSubtext}>View your enrolled campus placement rounds and launch proctored exams</p>
        </div>
        <Button style={btnGhost} icon={<ReloadOutlined />} onClick={fetchAssessments}>Refresh</Button>
      </div>

      {/* Metric cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 28 }}>
        <MetricCard
          title="TOTAL ENROLLED"
          value={assessments.length}
          subtitle="assigned rounds"
          icon={<FileTextOutlined />}
          color="#3B82F6"
        />
        <MetricCard
          title="ACTIVE / READY"
          value={activeCount}
          subtitle="ready to attempt"
          icon={<PlayCircleOutlined />}
          color="#F59E0B"
        />
        <MetricCard
          title="COMPLETED"
          value={completedCount}
          subtitle="submitted or evaluated"
          icon={<CheckCircleOutlined />}
          color="#10B981"
        />
      </div>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <Input
          placeholder="Search by drive or round..."
          prefix={<SearchOutlined style={{ color: '#71717A' }} />}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          style={{
            background: '#121216', border: '1px solid #27272A', color: '#FAFAFA',
            borderRadius: 6, width: 320, height: 38,
          }}
          className="dark-input"
        />
      </div>

      {/* Table */}
      <div className="dark-table">
        <Table
          dataSource={filtered}
          columns={columns}
          loading={loading}
          rowKey={(r) => r.id || `${r.driveId}-${r.roundId}`}
          pagination={{ pageSize: 8 }}
          size="middle"
          style={{ background: 'transparent' }}
          locale={{ emptyText: 'No enrolled assessments yet' }}
        />
      </div>

      {/* Pre-Exam Consent Modal */}
      <Modal
        title={
          <span style={{ color: '#FAFAFA', fontWeight: 700, fontSize: 17 }}>
            {selectedExam?.effectiveStatus === 'IN_PROGRESS' ? 'Resume Proctored Assessment' : 'Begin Proctored Assessment'}
          </span>
        }
        open={consentOpen}
        onCancel={() => setConsentOpen(false)}
        footer={null}
        styles={modalStyles}
        style={{ top: 80 }}
        width={520}
        className="dark-modal"
      >
        {selectedExam && (
          <div style={{ marginTop: 12 }}>
            <div style={{
              background: '#18181B',
              border: '1px solid #27272A',
              borderRadius: 8,
              padding: '14px 16px',
              marginBottom: 16,
            }}>
              <div style={{ color: '#71717A', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {selectedExam.driveTitle}
              </div>
              <div style={{ color: '#FAFAFA', fontSize: 16, fontWeight: 700, marginTop: 4 }}>
                {selectedExam.roundNumber
                  ? `Round ${selectedExam.roundNumber}: ${selectedExam.roundTitle}`
                  : selectedExam.roundTitle}
              </div>
              <div style={{ color: '#A1A1AA', fontSize: 12, marginTop: 6 }}>
                Duration: <strong style={{ color: '#FAFAFA' }}>{selectedExam.durationMinutes} minutes</strong>
                {' · '}
                Mode: <strong style={{ color: '#60A5FA' }}>Fullscreen Proctored</strong>
              </div>
            </div>

            <div style={{
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              borderRadius: 8,
              padding: '12px 14px',
              marginBottom: 18,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#FBBF24', fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
                <WarningOutlined />
                Strict Proctoring & 3-Strike Policy
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, color: '#A1A1AA', fontSize: 12, lineHeight: 1.7 }}>
                <li>The exam runs strictly in fullscreen mode; right-click, copy, and paste are disabled.</li>
                <li>Switching tabs, minimizing, or exiting fullscreen records an integrity violation.</li>
                <li>Accumulating <strong style={{ color: '#FAFAFA' }}>3 violations</strong> will automatically lock and submit your exam.</li>
                <li>If disconnected, your timer continues from the original start time and saved answers are preserved.</li>
              </ul>
            </div>

            <div style={{ marginBottom: 20 }}>
              <Checkbox
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                style={{ color: '#FAFAFA', fontSize: 13 }}
              >
                I understand that 3 violations will auto-submit my exam
              </Checkbox>
            </div>

            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button style={btnGhost} onClick={() => setConsentOpen(false)}>
                Cancel
              </Button>
              <Button
                style={{
                  ...btnPrimary,
                  opacity: consentChecked ? 1 : 0.5,
                  cursor: consentChecked ? 'pointer' : 'not-allowed',
                }}
                disabled={!consentChecked}
                icon={<FullscreenOutlined />}
                onClick={handleBeginExam}
              >
                Enter Fullscreen &amp; Begin
              </Button>
            </Space>
          </div>
        )}
      </Modal>
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════
// SECTION 2 — EXAM GUIDELINES
// ═══════════════════════════════════════════════════════════════════
const ExamGuidelinesSection = () => {
  const rules = [
    {
      icon: <FullscreenOutlined style={{ color: '#3B82F6', fontSize: 18 }} />,
      title: 'Fullscreen Enforcement',
      desc: 'Assessments launch in mandatory fullscreen mode. Exiting fullscreen triggers an immediate warning and logs an integrity event on your session.',
    },
    {
      icon: <WarningOutlined style={{ color: '#F59E0B', fontSize: 18 }} />,
      title: '3-Strike Auto-Submit Policy',
      desc: 'Combined tab switches and fullscreen exits are tracked in real time. Reaching 3 violations automatically locks your attempt and submits your saved responses.',
    },
    {
      icon: <SyncOutlined style={{ color: '#10B981', fontSize: 18 }} />,
      title: 'Deterministic Reconnect Recovery',
      desc: 'Answers auto-save immediately on selection or typing pause. If your browser disconnects, clicking Resume Exam restores your exact question order and saved answers.',
    },
    {
      icon: <LockOutlined style={{ color: '#EF4444', fontSize: 18 }} />,
      title: 'Restricted Actions',
      desc: 'Context menus (right-click), copy, and paste are disabled inside the exam window. Questions are deterministically shuffled per candidate.',
    },
  ];

  return (
    <>
      <div style={sectionHeader}>
        <div>
          <h2 style={pageTitle}>Exam Guidelines</h2>
          <p style={sectionSubtext}>Review the proctoring rules before launching any live assessment</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
        {rules.map((rule) => (
          <div
            key={rule.title}
            style={{
              background: '#121216',
              border: '1px solid #27272A',
              borderRadius: 12,
              padding: 22,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <div style={{
                width: 36, height: 36, borderRadius: 8,
                background: '#18181B', border: '1px solid #27272A',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {rule.icon}
              </div>
              <h3 style={{ margin: 0, color: '#FAFAFA', fontSize: 15, fontWeight: 700 }}>{rule.title}</h3>
            </div>
            <p style={{ margin: 0, color: '#A1A1AA', fontSize: 13, lineHeight: 1.65 }}>
              {rule.desc}
            </p>
          </div>
        ))}
      </div>
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════
// MAIN COMPONENT — STUDENT DASHBOARD
// ═══════════════════════════════════════════════════════════════════
const StudentDashboard = () => {
  const { name, userId, logout } = useAuth();
  const [activeSection, setActiveSection] = useState(SECTIONS.ASSESSMENTS);
  const [siderCollapsed, setSiderCollapsed] = useState(false);

  const renderSection = () => {
    switch (activeSection) {
      case SECTIONS.ASSESSMENTS:
        return <MyAssessmentsSection userId={userId} />;
      case SECTIONS.GUIDELINES:
        return <ExamGuidelinesSection />;
      default:
        return null;
    }
  };

  return (
    <Layout style={{ minHeight: '100vh', background: theme.bg, fontFamily: theme.font }}>
      {/* ── Top Header ─────────────────────────────────────────── */}
      <Header style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: '#09090B', padding: '0 28px', height: 60,
        borderBottom: '1px solid #27272A',
        zIndex: 100,
      }}>
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'nowrap' }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            backgroundColor: '#18181B', border: '1px solid #27272A',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, fontSize: 18, color: '#3B82F6',
            userSelect: 'none',
          }}>
            R
          </div>
          <span style={{
            fontSize: 18, fontWeight: 700, color: '#FAFAFA',
            letterSpacing: '-0.02em',
          }}>
            Recruitr
          </span>
          <span style={{ color: '#71717A', fontSize: 16, userSelect: 'none', margin: '0 2px' }}>/</span>
          <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            padding: '3px 12px', borderRadius: 9999,
            fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em',
            backgroundColor: 'rgba(30, 58, 138, 0.5)',
            border: '1px solid #3B82F6',
            color: '#60A5FA',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            lineHeight: '16px',
            userSelect: 'none',
          }}>
            STUDENT CONSOLE
          </span>
        </div>

        {/* Right side */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <NotificationBell />
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: '#121216', border: '1px solid #27272A',
            borderRadius: 9999, padding: '4px 14px 4px 6px',
          }}>
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              background: '#3B82F6',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', fontWeight: 700, fontSize: 12,
            }}>
              {name ? name.charAt(0).toUpperCase() : 'S'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ color: '#FAFAFA', fontSize: 13, fontWeight: 600, lineHeight: 1.2 }}>{name || 'Student'}</span>
              <span style={{ color: '#71717A', fontSize: 10, lineHeight: 1 }}>Candidate</span>
            </div>
          </div>
          <Tooltip title="Sign out">
            <Button
              type="text"
              icon={<LogoutOutlined />}
              onClick={logout}
              style={{
                color: theme.textMuted,
                borderRadius: theme.radius,
                transition: theme.transition,
              }}
            />
          </Tooltip>
        </div>
      </Header>

      <Layout style={{ background: '#09090B' }}>
        {/* ── Left Sidebar ───────────────────────────────────── */}
        <Sider
          width={240}
          collapsible
          collapsed={siderCollapsed}
          onCollapse={(c) => setSiderCollapsed(c)}
          trigger={null}
          style={{
            background: '#09090B',
            borderRight: '1px solid #27272A',
            overflow: 'auto',
            height: 'calc(100vh - 60px)',
            position: 'sticky',
            top: 60,
            left: 0,
            padding: 0,
            margin: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ padding: '16px 0' }}>
            {!siderCollapsed && (
              <div style={{
                color: '#71717A', fontSize: 11, fontWeight: 700,
                textTransform: 'uppercase', letterSpacing: '0.08em',
                padding: '0 20px 12px',
              }}>
                Student Portal
              </div>
            )}
            <ConfigProvider
              theme={{
                components: {
                  Menu: {
                    itemBg: 'transparent',
                    itemColor: '#A1A1AA',
                    itemHoverBg: '#18181B',
                    itemHoverColor: '#FAFAFA',
                    itemSelectedBg: 'rgba(30, 58, 138, 0.5)',
                    itemSelectedColor: '#FFFFFF',
                    itemBorderRadius: 9999,
                    itemMarginInline: 10,
                    itemHeight: 40,
                    activeBarBorderWidth: 0,
                    activeBarWidth: 0,
                    activeBarHeight: 0,
                  },
                },
              }}
            >
              <Menu
                className="student-sidebar-menu"
                mode="inline"
                selectedKeys={[activeSection]}
                onClick={({ key }) => setActiveSection(key)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                }}
                items={Object.entries(sectionMeta).map(([key, meta]) => ({
                  key,
                  icon: <span style={{ fontSize: 18 }}>{meta.icon}</span>,
                  label: <span style={{ fontWeight: 500, fontSize: 13 }}>{meta.label}</span>,
                }))}
              />
            </ConfigProvider>
          </div>

          {/* Bottom Collapse toggle */}
          <div style={{ borderTop: '1px solid #27272A', padding: '12px 16px' }}>
            <div
              onClick={() => setSiderCollapsed(!siderCollapsed)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: siderCollapsed ? 'center' : 'space-between',
                color: '#71717A', fontSize: 12, cursor: 'pointer',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = '#FAFAFA'; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = '#71717A'; }}
            >
              {!siderCollapsed && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BookOutlined style={{ fontSize: 15 }} />
                  Candidate View
                </span>
              )}
              <span>{siderCollapsed ? '›' : '‹ Collapse'}</span>
            </div>
          </div>
        </Sider>

        {/* ── Main Content ───────────────────────────────────── */}
        <Content style={{
          padding: 32, background: theme.bg, minHeight: 'calc(100vh - 60px)',
          overflowY: 'auto',
        }}>
          <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: theme.textMuted, fontSize: 12 }}>Student Console</span>
            <span style={{ color: theme.textMuted, fontSize: 12 }}>›</span>
            <span style={{ color: theme.primary, fontSize: 12, fontWeight: 600 }}>
              {sectionMeta[activeSection]?.label}
            </span>
          </div>
          {renderSection()}
        </Content>
      </Layout>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* CSS OVERRIDES — Dark Theme for Ant Design Components  */}
      {/* ═══════════════════════════════════════════════════════ */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');

        .student-sidebar-menu.ant-menu {
          background: transparent !important;
          border: none !important;
          padding: 0 !important;
        }
        .student-sidebar-menu .ant-menu-item {
          border: 1px solid transparent !important;
          margin-top: 4px !important;
          margin-bottom: 4px !important;
          color: #A1A1AA !important;
          border-radius: 9999px !important;
          transition: all 0.2s ease !important;
        }
        .student-sidebar-menu .ant-menu-item:hover {
          color: #FAFAFA !important;
          background-color: #18181B !important;
        }
        .student-sidebar-menu .ant-menu-item-selected {
          background-color: rgba(30, 58, 138, 0.5) !important;
          border: 1px solid rgba(59, 130, 246, 0.8) !important;
          color: #FFFFFF !important;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3) !important;
        }
        .student-sidebar-menu .ant-menu-item-selected .ant-menu-item-icon {
          color: #60A5FA !important;
        }
        .student-sidebar-menu .ant-menu-item-selected::after,
        .student-sidebar-menu .ant-menu-item-selected::before {
          display: none !important;
        }

        .dark-table .ant-table {
          background: transparent !important;
          color: #FAFAFA !important;
          border: none !important;
        }
        .dark-table .ant-table-container {
          border: none !important;
        }
        .dark-table .ant-table-thead > tr > th {
          background: #121216 !important;
          color: #A1A1AA !important;
          border-bottom: 1px solid #27272A !important;
          border-right: none !important;
          font-size: 11px !important;
          font-weight: 500 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.06em !important;
          padding: 12px 16px !important;
        }
        .dark-table .ant-table-thead > tr > th::before {
          display: none !important;
        }
        .dark-table .ant-table-tbody > tr > td {
          border-bottom: 1px solid #27272A !important;
          border-right: none !important;
          padding: 12px 16px !important;
          color: #FAFAFA !important;
          background: transparent !important;
          transition: all 0.2s ease !important;
        }
        .dark-table .ant-table-tbody > tr:hover > td,
        .dark-table .ant-table-cell-row-hover {
          background: #18181B !important;
        }
        .dark-table .ant-empty-description {
          color: #71717A !important;
        }
        .dark-table .ant-table-placeholder {
          background: transparent !important;
        }
        .dark-table .ant-pagination .ant-pagination-item {
          background: #121216 !important;
          border-color: #27272A !important;
        }
        .dark-table .ant-pagination .ant-pagination-item a {
          color: #A1A1AA !important;
        }
        .dark-table .ant-pagination .ant-pagination-item-active {
          background: #2563EB !important;
          border-color: #2563EB !important;
        }
        .dark-table .ant-pagination .ant-pagination-item-active a {
          color: #fff !important;
        }
        .dark-table .ant-pagination .ant-pagination-prev button,
        .dark-table .ant-pagination .ant-pagination-next button {
          color: #A1A1AA !important;
        }

        .dark-input,
        .dark-input .ant-input {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
        }
        .dark-input:focus,
        .dark-input .ant-input:focus {
          border-color: #2563EB !important;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15) !important;
        }
        .dark-input::placeholder,
        .dark-input .ant-input::placeholder {
          color: #71717A !important;
        }

        .dark-modal .ant-modal-content {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          border-radius: 12px !important;
        }
        .dark-modal .ant-modal-header {
          background: transparent !important;
          border-bottom: 1px solid #27272A !important;
        }
        .dark-modal .ant-modal-footer {
          border-top: 1px solid #27272A !important;
        }
        .ant-modal-mask {
          background: rgba(0,0,0,0.65) !important;
          backdrop-filter: blur(4px) !important;
        }
        .ant-modal-close {
          color: #71717A !important;
        }
        .ant-modal-close:hover {
          color: #FAFAFA !important;
        }
        .ant-message-notice-content {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
        }
      `}</style>
    </Layout>
  );
};

export default StudentDashboard;
