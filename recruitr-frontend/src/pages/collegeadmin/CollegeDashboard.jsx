import React, { useState, useEffect, useCallback } from 'react';
import {
  Layout, Typography, Table, Modal, Form, Input, Select,
  Button, Tag, Space, Spin, Menu, message, Tooltip, Badge,
  ConfigProvider, Upload,
} from 'antd';
import {
  IdcardOutlined, TeamOutlined, InboxOutlined,
  PlusOutlined, LogoutOutlined, SettingOutlined,
  SearchOutlined, ReloadOutlined, UploadOutlined,
  BankOutlined, UserAddOutlined, FileTextOutlined,
  CheckCircleOutlined, CloseCircleOutlined,
  ClockCircleOutlined, BarChartOutlined,
  DownloadOutlined, TrophyOutlined,
} from '@ant-design/icons';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip as RechartsTooltip, Legend,
} from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import NotificationBell from '../../components/NotificationBell';
import enrollmentService from '../../api/enrollmentService';
import { getCollegeAnalytics } from '../../api/resultsService';
import axiosInstance from '../../api/axiosInstance';

const { Header, Sider, Content } = Layout;
const { Title, Text } = Typography;
const { Option } = Select;
const { Dragger } = Upload;

// ═══════════════════════════════════════════════════════════════════
// DESIGN SYSTEM — DARK THEME TOKENS (mirrored from CompanyDashboard)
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
  accentGlow:     'rgba(16, 185, 129, 0.12)',
  danger:         '#EF4444',
  dangerGlow:     'rgba(239, 68, 68, 0.12)',
  warning:        '#F59E0B',
  warningGlow:    'rgba(245, 158, 11, 0.12)',
  textPrimary:    '#FAFAFA',
  textSecondary:  '#A1A1AA',
  textMuted:      '#71717A',
  radius:         '6px',
  radiusLg:       '8px',
  radiusXl:       '12px',
  shadow:         '0 1px 3px rgba(0,0,0,0.3)',
  shadowLg:       '0 4px 16px rgba(0,0,0,0.4)',
  transition:     'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
  font:           "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

// ── Section keys ───────────────────────────────────────────────────
const SECTIONS = {
  DRIVES:     'DRIVES',
  STUDENTS:   'STUDENTS',
  ENROLLMENTS:'ENROLLMENTS',
  ANALYTICS:  'ANALYTICS',
};

const sectionMeta = {
  [SECTIONS.DRIVES]:      { icon: <IdcardOutlined />,     label: 'Assigned Drives',     desc: 'Drives assigned to your college' },
  [SECTIONS.STUDENTS]:    { icon: <TeamOutlined />,       label: 'Student Directory',   desc: 'Manage your student roster' },
  [SECTIONS.ENROLLMENTS]: { icon: <FileTextOutlined />,   label: 'Drive Enrollments',   desc: 'Enroll students & upload CSVs' },
  [SECTIONS.ANALYTICS]:   { icon: <BarChartOutlined />,   label: 'Placement Analytics', desc: 'Round funnel & shortlisted students' },
};

// ── Reusable style fragments ──────────────────────────────────────
const btnPrimary = {
  background: '#3B82F6',
  borderColor: '#3B82F6',
  color: '#FAFAFA',
  borderRadius: '8px',
  fontWeight: 600,
  fontSize: '13px',
  boxShadow: '0 2px 8px rgba(59, 130, 246, 0.25)',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  height: 38,
  transition: 'all 0.2s ease',
};

const btnGhost = {
  background: '#121216',
  borderColor: '#27272A',
  color: '#A1A1AA',
  borderRadius: '8px',
  fontWeight: 500,
  fontSize: '13px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  height: 38,
  transition: 'all 0.2s ease',
};

const sectionHeader = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 24,
};

const pageTitle = {
  color: theme.textPrimary,
  margin: 0,
  fontFamily: theme.font,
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
  mask: { background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' },
};

// ═══════════════════════════════════════════════════════════════════
// METRIC CARD — Compact flex layout matching Company Dashboard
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
      <span style={{
        fontSize: 11, color: '#71717A',
        fontFamily: "'JetBrains Mono', monospace",
        whiteSpace: 'nowrap',
      }}>{subtitle}</span>
    </div>
    {/* Bottom accent line */}
    <div style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, height: 2,
      background: `linear-gradient(90deg, ${color || '#3B82F6'}, transparent)`,
      opacity: 0.5,
    }} />
  </div>
);

// ═══════════════════════════════════════════════════════════════════
// SECTION 1 — ASSIGNED DRIVES
// ═══════════════════════════════════════════════════════════════════
const AssignedDrivesSection = ({ userId, onEnrollStudents }) => {
  const [driveAssignments, setDriveAssignments] = useState([]);
  const [driveDetails, setDriveDetails] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterText, setFilterText] = useState('');

  const fetchDrives = useCallback(async () => {
    setLoading(true);
    try {
      const res = await enrollmentService.getAssignedDrives(userId);
      const assignments = Array.isArray(res.data) ? res.data : res.data?.content || [];
      setDriveAssignments(assignments);

      // Fetch drive details and rounds for each assignment
      const details = await Promise.allSettled(
        assignments.map(async (a) => {
          const [driveRes, roundsRes] = await Promise.all([
            axiosInstance.get(`/api/v1/drives/${a.driveId}`),
            axiosInstance.get(`/api/v1/drives/${a.driveId}/rounds`).catch((err) => {
              console.error(`Failed to fetch rounds for drive ${a.driveId}:`, err);
              return { data: [] };
            }),
          ]);
          return {
            ...(driveRes.data || {}),
            rounds: Array.isArray(roundsRes.data) ? roundsRes.data : [],
          };
        })
      );
      setDriveDetails(details.map((d, i) => {
        if (d.status === 'rejected') {
          console.error(`Failed to fetch drive details for driveId ${assignments[i].driveId}:`, d.reason);
          return { ...assignments[i], rounds: [] };
        }
        return {
          ...assignments[i],
          ...d.value,
        };
      }));
    } catch (e) {
      console.error('Failed to fetch assigned drives:', e);
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to fetch assigned drives');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { fetchDrives(); }, [fetchDrives]);

  const filtered = driveDetails.filter(d =>
    !filterText || (d.companyName || d.title || d.description || '').toLowerCase().includes(filterText.toLowerCase())
  );

  const publishedCount = driveDetails.filter(d => d.status === 'PUBLISHED' || d.published).length;
  const totalRounds = driveDetails.reduce((sum, d) => sum + (d.rounds?.length || 0), 0);

  const columns = [
    {
      title: 'DRIVE', dataIndex: 'title', key: 'title',
      render: (t, r) => (
        <div>
          <div style={{ color: '#FAFAFA', fontWeight: 600, fontSize: 13 }}>{t || `Drive #${r.driveId}`}</div>
          <div style={{ color: '#71717A', fontSize: 11 }}>{r.companyName || (r.companyId ? `Company #${r.companyId}` : '-')}</div>
        </div>
      ),
    },
    {
      title: 'STATUS', dataIndex: 'status', key: 'status',
      render: (s, r) => {
        if (s === 'PUBLISHED' || r.published) {
          return <Tag color="green" style={{ borderRadius: 9999, fontSize: 11 }}>Published</Tag>;
        }
        if (s === 'CLOSED') {
          return <Tag color="red" style={{ borderRadius: 9999, fontSize: 11 }}>Closed</Tag>;
        }
        return <Tag color="orange" style={{ borderRadius: 9999, fontSize: 11 }}>{s || 'Draft'}</Tag>;
      },
    },
    {
      title: 'ROUNDS', dataIndex: 'rounds', key: 'rounds',
      render: r => <span style={{ color: '#A1A1AA', fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}>{r?.length || 0}</span>,
    },
    {
      title: 'ASSIGNED', dataIndex: 'assignedAt', key: 'assignedAt',
      render: d => <span style={{ color: '#71717A', fontSize: 12 }}>{d ? new Date(d).toLocaleDateString() : '-'}</span>,
    },
    {
      title: 'ACTION', key: 'action',
      render: (_, r) => (
        <Button style={btnPrimary} size="small" onClick={() => onEnrollStudents(r)}>
          Enroll Students
        </Button>
      ),
    },
  ];

  return (
    <>
      <div style={sectionHeader}>
        <div>
          <h2 style={pageTitle}>Assigned Drives</h2>
          <p style={sectionSubtext}>Drives your college has been assigned to by companies</p>
        </div>
        <Button style={btnGhost} icon={<ReloadOutlined />} onClick={fetchDrives}>Refresh</Button>
      </div>

      {/* Metric cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 28 }}>
        <MetricCard title="TOTAL DRIVES" value={driveDetails.length} subtitle="assigned" icon={<IdcardOutlined />} color="#3B82F6" />
        <MetricCard title="PUBLISHED" value={publishedCount} subtitle="active" icon={<CheckCircleOutlined />} color="#10B981" />
        <MetricCard title="TOTAL ROUNDS" value={totalRounds} subtitle="across drives" icon={<BankOutlined />} color="#F59E0B" />
      </div>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <Input
          placeholder="Search drives..."
          prefix={<SearchOutlined style={{ color: '#71717A' }} />}
          value={filterText}
          onChange={e => setFilterText(e.target.value)}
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
          rowKey={r => r.id || r.driveId}
          pagination={{ pageSize: 8 }}
          size="middle"
          style={{ background: 'transparent' }}
        />
      </div>
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════
// SECTION 2 — STUDENT DIRECTORY
// ═══════════════════════════════════════════════════════════════════
const StudentDirectorySection = ({ userId }) => {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [form] = Form.useForm();

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await enrollmentService.getCollegeStudents(userId);
      setStudents(res.data || []);
    } catch (e) {
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to fetch students');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { fetchStudents(); }, [fetchStudents]);

  const handleAddStudent = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      await enrollmentService.registerStudent({
        ...values,
        role: 'STUDENT',
        collegeId: Number(userId),
      });
      message.success('Student registered successfully');
      form.resetFields();
      setModalOpen(false);
      fetchStudents();
    } catch (e) {
      if (e.errorFields) return;
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to register student');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = students.filter(s =>
    !filterText || (s.name || s.email || s.sapId || '').toLowerCase().includes(filterText.toLowerCase())
  );

  const activeCount = students.filter(s => s.active).length;

  const columns = [
    {
      title: 'SAP ID', dataIndex: 'sapId', key: 'sapId',
      render: v => <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#A1A1AA' }}>{v}</span>,
    },
    {
      title: 'NAME', dataIndex: 'name', key: 'name',
      render: v => <span style={{ color: '#FAFAFA', fontWeight: 600, fontSize: 13 }}>{v}</span>,
    },
    {
      title: 'EMAIL', dataIndex: 'email', key: 'email',
      render: v => <span style={{ color: '#A1A1AA', fontSize: 12 }}>{v}</span>,
    },
    {
      title: 'STATUS', dataIndex: 'active', key: 'active',
      render: v => v
        ? <Tag icon={<CheckCircleOutlined />} color="green" style={{ borderRadius: 9999, fontSize: 11 }}>Active</Tag>
        : <Tag icon={<CloseCircleOutlined />} color="red" style={{ borderRadius: 9999, fontSize: 11 }}>Inactive</Tag>,
    },
    {
      title: 'REGISTERED', dataIndex: 'createdAt', key: 'createdAt',
      render: d => <span style={{ color: '#71717A', fontSize: 12 }}>{d ? new Date(d).toLocaleDateString() : '-'}</span>,
    },
  ];

  return (
    <>
      <div style={sectionHeader}>
        <div>
          <h2 style={pageTitle}>Student Directory</h2>
          <p style={sectionSubtext}>Manage your college's student roster</p>
        </div>
        <Space size={12}>
          <Button style={btnGhost} icon={<ReloadOutlined />} onClick={fetchStudents}>Refresh</Button>
          <Button style={btnPrimary} icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>Add Student</Button>
        </Space>
      </div>

      {/* Metric cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 28 }}>
        <MetricCard title="TOTAL STUDENTS" value={students.length} subtitle="registered" icon={<TeamOutlined />} color="#3B82F6" />
        <MetricCard title="ACTIVE" value={activeCount} subtitle="eligible" icon={<CheckCircleOutlined />} color="#10B981" />
        <MetricCard title="INACTIVE" value={students.length - activeCount} subtitle="deactivated" icon={<CloseCircleOutlined />} color="#EF4444" />
      </div>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <Input
          placeholder="Search by name, email, or SAP ID..."
          prefix={<SearchOutlined style={{ color: '#71717A' }} />}
          value={filterText}
          onChange={e => setFilterText(e.target.value)}
          style={{
            background: '#121216', border: '1px solid #27272A', color: '#FAFAFA',
            borderRadius: 6, width: 360, height: 38,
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
          rowKey="id"
          pagination={{ pageSize: 10 }}
          size="middle"
          style={{ background: 'transparent' }}
        />
      </div>

      {/* Add Student Modal */}
      <Modal
        title={<span style={{ color: '#FAFAFA', fontWeight: 700, fontSize: 16 }}>Register New Student</span>}
        open={modalOpen}
        onCancel={() => { setModalOpen(false); form.resetFields(); }}
        onOk={handleAddStudent}
        confirmLoading={submitting}
        okText="Register"
        okButtonProps={{ style: btnPrimary }}
        cancelButtonProps={{ style: btnGhost }}
        styles={modalStyles}
        style={{ top: 80 }}
        width={480}
        className="dark-modal"
      >
        <Form form={form} layout="vertical" className="dark-form" style={{ marginTop: 16 }}>
          <Form.Item name="sapId" label="SAP ID" rules={[{ required: true, message: 'SAP ID is required' }]}>
            <Input placeholder="e.g. 500091234" className="dark-input" style={{ height: 38 }} />
          </Form.Item>
          <Form.Item name="name" label="Full Name" rules={[{ required: true, message: 'Name is required' }]}>
            <Input placeholder="e.g. Rahul Sharma" className="dark-input" style={{ height: 38 }} />
          </Form.Item>
          <Form.Item name="email" label="Email" rules={[
            { required: true, message: 'Email is required' },
            { type: 'email', message: 'Enter a valid email' },
          ]}>
            <Input placeholder="e.g. rahul@college.edu" className="dark-input" style={{ height: 38 }} />
          </Form.Item>
          <Form.Item name="password" label="Password" rules={[{ required: true, message: 'Password is required' }]}>
            <Input.Password placeholder="Initial password" className="dark-input" style={{ height: 38 }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════
// SECTION 3 — DRIVE ENROLLMENTS & CSV BULK UPLOAD
// ═══════════════════════════════════════════════════════════════════
const DriveEnrollmentsSection = ({ userId, selectedDrive }) => {
  const [driveAssignments, setDriveAssignments] = useState([]);
  const [selectedDriveId, setSelectedDriveId] = useState(selectedDrive?.driveId || null);
  const [roundId, setRoundId] = useState(null);
  const [enrolled, setEnrolled] = useState([]);
  const [loading, setLoading] = useState(false);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [enrollSubmitting, setEnrollSubmitting] = useState(false);
  const [students, setStudents] = useState([]);
  const [enrollForm] = Form.useForm();
  const [uploading, setUploading] = useState(false);
  const [driveRounds, setDriveRounds] = useState([]);

  // Fetch assigned drives for dropdown (enriched with drive titles)
  const fetchAssignedDrives = useCallback(async () => {
    try {
      const res = await enrollmentService.getAssignedDrives(userId);
      const assignments = Array.isArray(res.data) ? res.data : res.data?.content || [];
      const details = await Promise.allSettled(
        assignments.map(a => axiosInstance.get(`/api/v1/drives/${a.driveId}`))
      );
      const enriched = assignments.map((a, i) => {
        const result = details[i];
        if (result.status === 'rejected') {
          console.error(`Failed to fetch drive details for driveId ${a.driveId}:`, result.reason);
          return a;
        }
        return {
          ...a,
          ...(result.value?.data || {}),
        };
      });
      setDriveAssignments(enriched);
    } catch (e) {
      console.error('Failed to fetch assigned drives:', e);
    }
  }, [userId]);

  useEffect(() => { fetchAssignedDrives(); }, [fetchAssignedDrives]);

  // When selectedDrive prop changes (from Drives section "Enroll Students" button)
  useEffect(() => {
    if (selectedDrive?.driveId) {
      setSelectedDriveId(selectedDrive.driveId);
      setRoundId(null);
    }
  }, [selectedDrive]);

  // Fetch drive rounds when drive selected
  useEffect(() => {
    if (!selectedDriveId) {
      setDriveRounds([]);
      return;
    }
    (async () => {
      try {
        const res = await axiosInstance.get(`/api/v1/drives/${selectedDriveId}/rounds`);
        const roundsList = Array.isArray(res.data) ? res.data : res.data?.content || [];
        setDriveRounds(roundsList);
      } catch (e) {
        console.error(`Failed to fetch rounds for drive ${selectedDriveId}:`, e);
        message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to fetch drive rounds');
        setDriveRounds([]);
      }
    })();
  }, [selectedDriveId]);

  // Fetch enrolled students
  const fetchEnrolled = useCallback(async () => {
    if (!selectedDriveId) return;
    setLoading(true);
    try {
      const res = await enrollmentService.getEnrolledStudentsByDrive(selectedDriveId);
      setEnrolled(res.data || []);
    } catch (e) {
      console.error(`Failed to fetch enrollments for drive ${selectedDriveId}:`, e);
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to fetch enrollments');
    } finally {
      setLoading(false);
    }
  }, [selectedDriveId]);

  useEffect(() => { fetchEnrolled(); }, [fetchEnrolled]);

  // Fetch students for individual enroll dropdown
  const fetchStudents = useCallback(async () => {
    try {
      const res = await enrollmentService.getCollegeStudents(userId);
      setStudents(res.data || []);
    } catch (e) {
      console.error('Failed to fetch college students:', e);
    }
  }, [userId]);

  useEffect(() => { fetchStudents(); }, [fetchStudents]);

  const roundOptions = driveRounds.map(r => ({
    value: r.id,
    label: `Round ${r.roundNumber}: ${r.title}`,
  }));

  const driveOptions = driveAssignments.map(a => ({
    value: a.driveId,
    label: a.title ? `${a.title} (Drive #${a.driveId})` : `Drive #${a.driveId}`,
  }));

  // Individual enroll
  const handleEnrollStudent = async () => {
    try {
      const values = await enrollForm.validateFields();
      setEnrollSubmitting(true);
      await enrollmentService.enrollSingleStudent(Number(selectedDriveId), {
        studentId: Number(values.studentId),
        driveId: Number(selectedDriveId),
        roundId: Number(values.roundId),
      });
      message.success('Student enrolled successfully');
      enrollForm.resetFields();
      setEnrollModalOpen(false);
      fetchEnrolled();
    } catch (e) {
      if (e.errorFields) return;
      console.error('Enroll error:', e.response?.data || e);
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to enroll student');
    } finally {
      setEnrollSubmitting(false);
    }
  };

  // CSV upload
  const handleCsvUpload = async (info) => {
    const file = info.file;
    if (!selectedDriveId || !roundId) {
      message.error('Please select a drive and round first');
      return;
    }
    setUploading(true);
    try {
      const res = await enrollmentService.bulkEnrollStudents(selectedDriveId, roundId, file);
      const data = res.data;
      message.success(`Bulk upload complete — ${data.success} enrolled, ${data.failed} failed`);
      if (data.errors?.length) {
        data.errors.slice(0, 5).forEach(err => message.warning(err));
      }
      fetchEnrolled();
    } catch (e) {
      message.error(e.response?.data?.error || e.response?.data?.message || 'CSV upload failed');
    } finally {
      setUploading(false);
    }
  };

  const statusColor = {
    ENROLLED: 'blue',
    COMPLETED: 'green',
    ELIMINATED: 'red',
    IN_PROGRESS: 'orange',
  };

  const columns = [
    {
      title: 'ID', dataIndex: 'id', key: 'id',
      render: v => <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#71717A' }}>#{v}</span>,
    },
    {
      title: 'STUDENT ID', dataIndex: 'studentId', key: 'studentId',
      render: v => <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#A1A1AA' }}>{v}</span>,
    },
    {
      title: 'ROUND ID', dataIndex: 'roundId', key: 'roundId',
      render: v => <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#A1A1AA' }}>{v}</span>,
    },
    {
      title: 'STATUS', dataIndex: 'status', key: 'status',
      render: v => <Tag color={statusColor[v] || 'default'} style={{ borderRadius: 9999, fontSize: 11 }}>{v}</Tag>,
    },
    {
      title: 'ENROLLED AT', dataIndex: 'enrolledAt', key: 'enrolledAt',
      render: d => <span style={{ color: '#71717A', fontSize: 12 }}>{d ? new Date(d).toLocaleString() : '-'}</span>,
    },
  ];

  return (
    <>
      <div style={sectionHeader}>
        <div>
          <h2 style={pageTitle}>Drive Enrollments</h2>
          <p style={sectionSubtext}>Enroll students individually or upload CSV rosters</p>
        </div>
        <Space size={12}>
          <Button style={btnGhost} icon={<ReloadOutlined />} onClick={fetchEnrolled}>Refresh</Button>
          <Button
            style={btnPrimary}
            icon={<UserAddOutlined />}
            onClick={() => setEnrollModalOpen(true)}
            disabled={!selectedDriveId}
          >
            Enroll Student
          </Button>
        </Space>
      </div>

      {/* Drive & Round Selectors */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
        <div style={{ flex: 1 }}>
          <label style={{ color: '#A1A1AA', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 6 }}>
            Select Drive
          </label>
          <Select
            placeholder="Choose a drive"
            value={selectedDriveId}
            onChange={v => { setSelectedDriveId(v); setRoundId(null); enrollForm.setFieldValue('roundId', undefined); }}
            style={{ width: '100%' }}
            className="dark-select"
            popupClassName="dark-dropdown"
            allowClear
            options={driveOptions}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ color: '#A1A1AA', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 6 }}>
            Select Round (for CSV Upload)
          </label>
          <Select
            placeholder="Choose a round"
            value={roundId}
            onChange={v => setRoundId(v)}
            style={{ width: '100%' }}
            className="dark-select"
            popupClassName="dark-dropdown"
            allowClear
            disabled={!selectedDriveId}
            options={roundOptions}
          />
        </div>
      </div>

      {/* CSV Upload Area */}
      {selectedDriveId && roundId && (
        <div style={{
          background: '#121216', border: '1px solid #27272A', borderRadius: 12,
          padding: 20, marginBottom: 24,
        }}>
          <div style={{ color: '#A1A1AA', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 12 }}>
            BULK CSV ENROLLMENT
          </div>
          <Dragger
            name="file"
            accept=".csv"
            showUploadList={false}
            customRequest={({ file, onSuccess }) => {
              handleCsvUpload({ file });
              onSuccess('ok');
            }}
            disabled={uploading}
            style={{
              background: '#09090B',
              border: '1px dashed #27272A',
              borderRadius: 8,
              padding: '20px 0',
            }}
          >
            <p style={{ marginBottom: 8 }}>
              <InboxOutlined style={{ fontSize: 36, color: '#3B82F6' }} />
            </p>
            <p style={{ color: '#A1A1AA', fontSize: 13, margin: 0 }}>
              {uploading ? 'Uploading...' : 'Click or drag CSV file to upload'}
            </p>
            <p style={{ color: '#71717A', fontSize: 11, margin: '4px 0 0' }}>
              Required columns: sapId, name, email, branch
            </p>
          </Dragger>
        </div>
      )}

      {/* Enrolled Students Table */}
      <div className="dark-table">
        <Table
          dataSource={enrolled}
          columns={columns}
          loading={loading}
          rowKey="id"
          pagination={{ pageSize: 10 }}
          size="middle"
          style={{ background: 'transparent' }}
          locale={{ emptyText: selectedDriveId ? 'No students enrolled yet' : 'Select a drive to view enrollments' }}
        />
      </div>

      {/* Individual Enroll Modal */}
      <Modal
        title={<span style={{ color: '#FAFAFA', fontWeight: 700, fontSize: 16 }}>Enroll Student</span>}
        open={enrollModalOpen}
        onCancel={() => { setEnrollModalOpen(false); enrollForm.resetFields(); }}
        onOk={handleEnrollStudent}
        confirmLoading={enrollSubmitting}
        okText="Enroll"
        okButtonProps={{ style: btnPrimary }}
        cancelButtonProps={{ style: btnGhost }}
        styles={modalStyles}
        style={{ top: 80 }}
        width={480}
        className="dark-modal"
      >
        <Form form={enrollForm} layout="vertical" className="dark-form" style={{ marginTop: 16 }}>
          <Form.Item name="studentId" label="Student" rules={[{ required: true, message: 'Select a student' }]}>
            <Select
              placeholder="Search and select student"
              showSearch
              optionFilterProp="children"
              className="dark-select"
              popupClassName="dark-dropdown"
            >
              {students.map(s => (
                <Option key={s.id} value={s.id}>{s.name} — {s.sapId}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="roundId" label="Round" rules={[{ required: true, message: 'Select a round' }]}>
            <Select
              placeholder="Select round"
              className="dark-select"
              popupClassName="dark-dropdown"
              options={roundOptions}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════
// SECTION 4 — PLACEMENT ANALYTICS
// ═══════════════════════════════════════════════════════════════════
const escapeCsvCell = (value) => {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const FunnelChartTooltip = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  return (
    <div style={{
      background: '#121216',
      border: '1px solid #27272A',
      borderRadius: 8,
      padding: '10px 14px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
      minWidth: 190,
    }}>
      <div style={{ color: '#FAFAFA', fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
        {row?.fullLabel || row?.name}
      </div>
      {row?.driveTitle && (
        <div style={{ color: '#71717A', fontSize: 11, marginBottom: 8 }}>{row.driveTitle}</div>
      )}
      {payload.map((entry) => (
        <div key={entry.dataKey} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
          <span style={{ color: entry.color, fontWeight: 500 }}>{entry.name}</span>
          <span style={{ color: '#FAFAFA', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>{entry.value}</span>
        </div>
      ))}
      <div style={{ borderTop: '1px solid #27272A', marginTop: 6, paddingTop: 6, fontSize: 11, color: '#A1A1AA', display: 'flex', justifyContent: 'space-between' }}>
        <span>Avg Score: <strong style={{ color: '#FAFAFA' }}>{Number(row?.avgScore ?? 0).toFixed(2)}</strong></span>
        <span>Pass: <strong style={{ color: '#10B981' }}>{Number(row?.passRate ?? 0).toFixed(1)}%</strong></span>
      </div>
    </div>
  );
};

const PlacementAnalyticsSection = ({ userId }) => {
  const [drives, setDrives] = useState([]);
  const [selectedDriveId, setSelectedDriveId] = useState('ALL');
  const [analytics, setAnalytics] = useState(null);
  const [studentMap, setStudentMap] = useState({});
  const [loading, setLoading] = useState(false);

  const loadSupportingData = useCallback(async () => {
    try {
      const [assignedRes, studentsRes] = await Promise.allSettled([
        enrollmentService.getAssignedDrives(userId),
        enrollmentService.getCollegeStudents(userId),
      ]);

      if (studentsRes.status === 'fulfilled') {
        const map = {};
        (studentsRes.value?.data || []).forEach((s) => {
          map[s.id] = s;
        });
        setStudentMap(map);
      }

      if (assignedRes.status === 'fulfilled') {
        const assignments = Array.isArray(assignedRes.value?.data)
          ? assignedRes.value.data
          : assignedRes.value?.data?.content || [];
        const details = await Promise.allSettled(
          assignments.map((a) => axiosInstance.get(`/api/v1/drives/${a.driveId}`))
        );
        const enriched = assignments.map((a, idx) => ({
          driveId: a.driveId,
          title: details[idx]?.status === 'fulfilled'
            ? (details[idx].value?.data?.title || `Drive #${a.driveId}`)
            : `Drive #${a.driveId}`,
        }));
        setDrives(enriched);
      }
    } catch (e) {
      console.error('Failed to load analytics metadata:', e);
    }
  }, [userId]);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const filterParam = selectedDriveId && selectedDriveId !== 'ALL' ? Number(selectedDriveId) : null;
      const data = await getCollegeAnalytics(filterParam);
      setAnalytics(data);
    } catch (e) {
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to fetch placement analytics');
    } finally {
      setLoading(false);
    }
  }, [selectedDriveId]);

  useEffect(() => {
    loadSupportingData();
  }, [loadSupportingData]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const summary = analytics?.summary || {};
  const roundFunnel = analytics?.roundFunnel || [];
  const shortlistedStudents = analytics?.shortlistedStudents || [];

  const chartData = roundFunnel.map((item) => ({
    name: selectedDriveId === 'ALL' && drives.length > 1
      ? `D${item.driveId} · R${item.roundNumber || '?'}`
      : `R${item.roundNumber || '?'}: ${item.roundTitle || ''}`.slice(0, 22),
    fullLabel: `Round ${item.roundNumber || ''}: ${item.roundTitle || `Round #${item.roundId}`}`,
    driveTitle: item.driveTitle,
    enrolled: item.enrolledCount ?? 0,
    submitted: item.submittedCount ?? 0,
    advanced: item.advancedCount ?? 0,
    avgScore: item.avgScore ?? 0,
    passRate: item.passRate ?? 0,
  }));

  const handleExportCsv = () => {
    if (shortlistedStudents.length === 0) {
      message.warning('No shortlisted students to export');
      return;
    }

    const headers = [
      'Student ID',
      'Student Name',
      'SAP ID',
      'Drive',
      'Round',
      'MCQ Score',
      'Coding Score',
      'Subjective Score',
      'Total Score',
      'Percentile',
      'Status',
    ];

    const rows = shortlistedStudents.map((r) => {
      const stu = studentMap[r.studentId];
      return [
        r.studentId,
        stu?.name || `Student #${r.studentId}`,
        stu?.sapId || '',
        r.driveTitle || `Drive #${r.driveId}`,
        r.roundNumber ? `Round ${r.roundNumber}: ${r.roundTitle || ''}` : (r.roundTitle || `Round #${r.roundId}`),
        r.mcqScore ?? 0,
        r.codingScore ?? 0,
        r.subjectiveScore ?? 0,
        r.totalScore ?? 0,
        r.percentile != null ? `${Number(r.percentile).toFixed(2)}%` : '-',
        r.status || 'ADVANCED',
      ].map(escapeCsvCell).join(',');
    });

    const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const selectedDriveObj = drives.find((d) => String(d.driveId) === String(selectedDriveId));
    const driveOrAll = selectedDriveId === 'ALL'
      ? 'all'
      : (selectedDriveObj?.title || `drive_${selectedDriveId}`).replace(/\s+/g, '_').toLowerCase();
    link.href = url;
    link.download = `college_shortlist_${driveOrAll}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    message.success('Shortlist CSV exported');
  };

  const shortlistColumns = [
    {
      title: 'STUDENT',
      dataIndex: 'studentId',
      key: 'studentId',
      render: (studentId) => {
        const stu = studentMap[studentId];
        return (
          <div>
            <div style={{ color: '#FAFAFA', fontWeight: 600, fontSize: 13 }}>
              {stu?.name || `Student #${studentId}`}
            </div>
            <div style={{ color: '#71717A', fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }}>
              {stu?.sapId || `ID #${studentId}`}
            </div>
          </div>
        );
      },
    },
    {
      title: 'DRIVE',
      dataIndex: 'driveTitle',
      key: 'driveTitle',
      render: (val, r) => (
        <span style={{ color: '#E4E4E7', fontSize: 13 }}>{val || `Drive #${r.driveId}`}</span>
      ),
    },
    {
      title: 'ROUND',
      dataIndex: 'roundTitle',
      key: 'roundTitle',
      render: (val, r) => (
        <span style={{ color: '#A1A1AA', fontSize: 12 }}>
          {r.roundNumber ? `R${r.roundNumber}: ${val || ''}` : (val || `Round #${r.roundId}`)}
        </span>
      ),
    },
    {
      title: 'MCQ',
      dataIndex: 'mcqScore',
      key: 'mcqScore',
      render: (v) => (
        <span style={{ color: '#60A5FA', fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
          {v ?? 0}
        </span>
      ),
    },
    {
      title: 'CODING',
      dataIndex: 'codingScore',
      key: 'codingScore',
      render: (v) => (
        <span style={{ color: '#34D399', fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
          {v ?? 0}
        </span>
      ),
    },
    {
      title: 'SUBJECTIVE',
      dataIndex: 'subjectiveScore',
      key: 'subjectiveScore',
      render: (v) => (
        <span style={{ color: '#A1A1AA', fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
          {v ?? 0}
        </span>
      ),
    },
    {
      title: 'TOTAL SCORE',
      dataIndex: 'totalScore',
      key: 'totalScore',
      render: (v) => (
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          color: '#10B981',
          padding: '2px 8px',
          borderRadius: 6,
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: 700,
          fontSize: 12,
        }}>
          {v ?? 0}
        </span>
      ),
    },
    {
      title: 'PERCENTILE',
      dataIndex: 'percentile',
      key: 'percentile',
      render: (v) => (
        <span style={{ color: '#A1A1AA', fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}>
          {v != null ? `${Number(v).toFixed(2)}%` : '-'}
        </span>
      ),
    },
    {
      title: 'STATUS',
      dataIndex: 'status',
      key: 'status',
      render: (status) => (
        <Tag color="green" style={{ borderRadius: 9999, fontSize: 11, fontWeight: 600 }}>
          {status || 'ADVANCED'}
        </Tag>
      ),
    },
  ];

  return (
    <>
      {/* Header & Filter Ribbon */}
      <div style={{ ...sectionHeader, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={pageTitle}>Placement Analytics</h2>
          <p style={sectionSubtext}>Track student progression, round conversion funnel, and shortlists</p>
        </div>
        <Space size={10} wrap>
          <Select
            value={selectedDriveId}
            onChange={(val) => setSelectedDriveId(val)}
            className="dark-select"
            popupClassName="dark-dropdown"
            style={{ width: 250, height: 38 }}
            options={[
              { value: 'ALL', label: 'All Drives' },
              ...drives.map((d) => ({ value: String(d.driveId), label: d.title })),
            ]}
          />
          <Button
            style={btnGhost}
            icon={<ReloadOutlined spin={loading} />}
            loading={loading}
            onClick={() => {
              loadSupportingData();
              fetchAnalytics();
            }}
          >
            Refresh
          </Button>
        </Space>
      </div>

      {/* 4 KPI Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16, marginBottom: 24 }}>
        <MetricCard
          title="TOTAL STUDENTS"
          value={summary.totalStudents ?? 0}
          subtitle="registered"
          icon={<TeamOutlined />}
          color="#3B82F6"
        />
        <MetricCard
          title="TOTAL SUBMISSIONS"
          value={summary.totalSubmissions ?? 0}
          subtitle={`${summary.totalDrives ?? 0} drives`}
          icon={<FileTextOutlined />}
          color="#60A5FA"
        />
        <MetricCard
          title="STUDENTS ADVANCED"
          value={summary.totalAdvanced ?? 0}
          subtitle="shortlisted"
          icon={<CheckCircleOutlined />}
          color="#10B981"
        />
        <MetricCard
          title="QUALIFICATION RATE"
          value={`${Number(summary.qualificationRate ?? 0).toFixed(2)}%`}
          subtitle={`${summary.totalEliminated ?? 0} eliminated`}
          icon={<TrophyOutlined />}
          color="#F59E0B"
        />
      </div>

      {/* Round-Wise Conversion Funnel Chart */}
      <div style={{
        backgroundColor: '#121216',
        border: '1px solid #27272A',
        borderRadius: 12,
        padding: 20,
        marginBottom: 24,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 style={{ color: '#FAFAFA', fontSize: 15, fontWeight: 700, margin: 0 }}>
              Round-Wise Conversion Funnel
            </h3>
            <p style={{ color: '#71717A', fontSize: 12, margin: '2px 0 0' }}>
              Comparison of enrolled, submitted, and advanced candidates across assessment rounds
            </p>
          </div>
        </div>

        {loading && !analytics ? (
          <div style={{ textAlign: 'center', padding: 60 }}>
            <Spin size="large" />
          </div>
        ) : chartData.length === 0 ? (
          <div style={{
            padding: 48,
            textAlign: 'center',
            background: '#09090B',
            borderRadius: 8,
            border: '1px dashed #27272A',
            color: '#71717A',
            fontSize: 13,
          }}>
            No round assessment data available yet for the selected drive filter.
          </div>
        ) : (
          <div style={{ width: '100%', height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#A1A1AA', fontSize: 12 }}
                  axisLine={{ stroke: '#27272A' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#A1A1AA', fontSize: 12 }}
                  axisLine={{ stroke: '#27272A' }}
                  tickLine={false}
                />
                <RechartsTooltip content={<FunnelChartTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#A1A1AA', paddingTop: 8 }} />
                <Bar dataKey="enrolled" name="Enrolled" fill="#3B82F6" radius={[4, 4, 0, 0]} maxBarSize={38} />
                <Bar dataKey="submitted" name="Submitted" fill="#F59E0B" radius={[4, 4, 0, 0]} maxBarSize={38} />
                <Bar dataKey="advanced" name="Advanced" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Shortlisted / Advanced Students Table */}
      <div style={{
        backgroundColor: '#121216',
        border: '1px solid #27272A',
        borderRadius: 12,
        overflow: 'hidden',
      }}>
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid #27272A',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3 style={{ color: '#FAFAFA', fontSize: 15, fontWeight: 700, margin: 0 }}>
              Shortlisted / Advanced Students
            </h3>
            <Tag color="green" style={{ borderRadius: 9999, margin: 0, fontWeight: 600 }}>
              {shortlistedStudents.length}
            </Tag>
          </div>
          <Button
            style={btnPrimary}
            icon={<DownloadOutlined />}
            onClick={handleExportCsv}
            disabled={shortlistedStudents.length === 0}
          >
            Export CSV
          </Button>
        </div>

        <div className="dark-table">
          <Table
            dataSource={shortlistedStudents}
            columns={shortlistColumns}
            loading={loading}
            rowKey={(r) => `${r.studentId}-${r.roundId}`}
            pagination={{ pageSize: 8 }}
            size="middle"
            style={{ background: 'transparent' }}
            locale={{ emptyText: <span style={{ color: '#71717A' }}>No advanced candidates yet</span> }}
          />
        </div>
      </div>
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════
// MAIN COMPONENT — COLLEGE DASHBOARD
// ═══════════════════════════════════════════════════════════════════
const CollegeDashboard = () => {
  const { name, userId, logout } = useAuth();
  const [activeSection, setActiveSection] = useState(SECTIONS.DRIVES);
  const [siderCollapsed, setSiderCollapsed] = useState(false);
  const [selectedDriveForEnroll, setSelectedDriveForEnroll] = useState(null);

  const handleEnrollStudents = (drive) => {
    setSelectedDriveForEnroll(drive);
    setActiveSection(SECTIONS.ENROLLMENTS);
  };

  const renderSection = () => {
    switch (activeSection) {
      case SECTIONS.DRIVES:
        return <AssignedDrivesSection userId={userId} onEnrollStudents={handleEnrollStudents} />;
      case SECTIONS.STUDENTS:
        return <StudentDirectorySection userId={userId} />;
      case SECTIONS.ENROLLMENTS:
        return <DriveEnrollmentsSection userId={userId} selectedDrive={selectedDriveForEnroll} />;
      case SECTIONS.ANALYTICS:
        return <PlacementAnalyticsSection userId={userId} />;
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
            COLLEGE ADMIN CONSOLE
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
              {name ? name.charAt(0).toUpperCase() : 'C'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ color: '#FAFAFA', fontSize: 13, fontWeight: 600, lineHeight: 1.2 }}>{name || 'College Admin'}</span>
              <span style={{ color: '#71717A', fontSize: 10, lineHeight: 1 }}>College Admin</span>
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
                T&P Console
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
                className="college-sidebar-menu"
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

          {/* Bottom Settings & Collapse toggle */}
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
                  <SettingOutlined style={{ fontSize: 15 }} />
                  Console Settings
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
          {/* Breadcrumb */}
          <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: theme.textMuted, fontSize: 12 }}>College Console</span>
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
        /* ── Google Font ── */
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');

        /* ── Sidebar Menu (Detached Rounded Pill Active State) ── */
        .college-sidebar-menu.ant-menu {
          background: transparent !important;
          border: none !important;
          padding: 0 !important;
        }
        .college-sidebar-menu .ant-menu-item {
          border: 1px solid transparent !important;
          margin-top: 4px !important;
          margin-bottom: 4px !important;
          color: #A1A1AA !important;
          border-radius: 9999px !important;
          transition: all 0.2s ease !important;
        }
        .college-sidebar-menu .ant-menu-item:hover {
          color: #FAFAFA !important;
          background-color: #18181B !important;
        }
        .college-sidebar-menu .ant-menu-item-selected {
          background-color: rgba(30, 58, 138, 0.5) !important;
          border: 1px solid rgba(59, 130, 246, 0.8) !important;
          color: #FFFFFF !important;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3) !important;
        }
        .college-sidebar-menu .ant-menu-item-selected .ant-menu-item-icon {
          color: #60A5FA !important;
        }
        .college-sidebar-menu .ant-menu-item-selected::after,
        .college-sidebar-menu .ant-menu-item-selected::before {
          display: none !important;
        }

        /* ── Table ── */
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
        .dark-table .ant-table-tbody > tr.ant-table-row-selected > td {
          background: rgba(37, 99, 235, 0.10) !important;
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
        .dark-table .ant-empty-description {
          color: #71717A !important;
        }
        .dark-table .ant-table-placeholder {
          background: transparent !important;
        }
        .dark-table .ant-table-bordered .ant-table-container {
          border: none !important;
        }

        /* ── Form Inputs ── */
        .dark-form .ant-form-item-label > label {
          color: #A1A1AA !important;
          font-size: 12px !important;
          font-weight: 500 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.04em !important;
        }
        .dark-input,
        .dark-input .ant-input,
        .dark-input .ant-input-number-input,
        .dark-form .ant-input,
        .dark-form .ant-input-number,
        .dark-form .ant-input-number-input,
        .dark-form .ant-input-password .ant-input {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
        }
        .dark-input:focus,
        .dark-input .ant-input:focus,
        .dark-form .ant-input:focus,
        .dark-form .ant-input-number-focused {
          border-color: #2563EB !important;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15) !important;
        }
        .dark-input::placeholder,
        .dark-input .ant-input::placeholder,
        .dark-form .ant-input::placeholder {
          color: #71717A !important;
        }

        /* ── Select ── */
        .dark-select .ant-select-selector {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
        }
        .dark-select .ant-select-selection-placeholder {
          color: #71717A !important;
        }
        .dark-select .ant-select-arrow {
          color: #71717A !important;
        }
        .dark-select .ant-select-clear {
          background: #121216 !important;
          color: #71717A !important;
        }
        .dark-dropdown {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          border-radius: 6px !important;
          box-shadow: 0 4px 16px rgba(0,0,0,0.4) !important;
        }
        .dark-dropdown .ant-select-item {
          color: #A1A1AA !important;
          border-radius: 4px !important;
        }
        .dark-dropdown .ant-select-item-option-active {
          background: #18181B !important;
        }
        .dark-dropdown .ant-select-item-option-selected {
          background: rgba(37, 99, 235, 0.10) !important;
          color: #2563EB !important;
          font-weight: 600 !important;
        }

        /* ── Modal ── */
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
          background: rgba(0,0,0,0.6) !important;
          backdrop-filter: blur(4px) !important;
        }
        .ant-modal-close {
          color: #71717A !important;
        }
        .ant-modal-close:hover {
          color: #FAFAFA !important;
        }

        /* ── Upload Dragger ── */
        .ant-upload-drag {
          border-color: #27272A !important;
          background: #09090B !important;
        }
        .ant-upload-drag:hover {
          border-color: #3B82F6 !important;
        }

        /* ── Message ── */
        .ant-message-notice-content {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
          box-shadow: 0 4px 16px rgba(0,0,0,0.4) !important;
        }

        /* ── Scrollbar ── */
        ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        ::-webkit-scrollbar-track {
          background: #09090B;
        }
        ::-webkit-scrollbar-thumb {
          background: #27272A;
          border-radius: 3px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: #71717A;
        }

        /* ── Sider trigger ── */
        .ant-layout-sider-trigger {
          background: #09090B !important;
          border-top: 1px solid #27272A !important;
          color: #71717A !important;
        }

        /* ── Tooltip ── */
        .ant-tooltip-inner {
          background: #121216 !important;
          color: #FAFAFA !important;
          border: 1px solid #27272A !important;
          border-radius: 6px !important;
          font-size: 12px !important;
        }
        .ant-tooltip-arrow::before {
          background: #121216 !important;
        }

        /* ── Spin ── */
        .ant-spin-dot-item {
          background: #2563EB !important;
        }

        /* ── Table Loading ── */
        .dark-table .ant-spin-nested-loading > div > .ant-spin .ant-spin-dot-item {
          background: #2563EB !important;
        }
      `}</style>
    </Layout>
  );
};

export default CollegeDashboard;
