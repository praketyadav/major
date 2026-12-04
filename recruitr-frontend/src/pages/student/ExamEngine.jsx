import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Button, Input, Select, Tag, Modal, Spin, Tabs, message, Space } from 'antd';
import {
  ClockCircleOutlined, WarningOutlined, FullscreenOutlined,
  FlagOutlined, FlagFilled, CheckCircleOutlined, LeftOutlined,
  RightOutlined, ClearOutlined, SendOutlined, SyncOutlined,
  PlayCircleOutlined, ReloadOutlined, CodeOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import Editor from '@monaco-editor/react';
import examService from '../../api/examService';

const { TextArea } = Input;

const MAX_STRIKES = 3;
const VIOLATION_COOLDOWN_MS = 1500;

const CODING_LANGUAGES = [
  { value: 'python', label: 'Python 3', monaco: 'python' },
  { value: 'java', label: 'Java', monaco: 'java' },
  { value: 'cpp', label: 'C++', monaco: 'cpp' },
  { value: 'c', label: 'C', monaco: 'c' },
  { value: 'javascript', label: 'JavaScript', monaco: 'javascript' },
];

const DEFAULT_BOILERPLATE = {
  python: `import sys\n\ndef solve():\n    data = sys.stdin.read().strip()\n    # Write your solution here\n\nif __name__ == "__main__":\n    solve()\n`,
  java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your solution here\n    }\n}\n`,
  cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Write your solution here\n    return 0;\n}\n`,
  c: `#include <stdio.h>\n\nint main() {\n    // Write your solution here\n    return 0;\n}\n`,
  javascript: `const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n\n// Write your solution here\n`,
};

const ExamEngine = () => {
  const { roundId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = location.state || {};

  const [loading, setLoading] = useState(true);
  const [sessionId, setSessionId] = useState(null);
  const [roundTitle, setRoundTitle] = useState(navState.roundTitle || `Round #${roundId}`);
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  // answers: { [questionId]: { selectedOption, subjectiveAnswer, codeLanguage } }
  const [answers, setAnswers] = useState({});
  const [markedForReview, setMarkedForReview] = useState({});
  const [timeLeft, setTimeLeft] = useState(null);
  const [violations, setViolations] = useState(0);
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'

  // Coding IDE states (keyed by questionId where helpful)
  const [runningCode, setRunningCode] = useState(false);
  const [runResultsByQ, setRunResultsByQ] = useState({});
  const [activeCaseIdx, setActiveCaseIdx] = useState(0);
  const [consoleTab, setConsoleTab] = useState('results');
  const [customInputByQ, setCustomInputByQ] = useState({});

  const [needsFullscreenPrompt, setNeedsFullscreenPrompt] = useState(false);
  const [warningModal, setWarningModal] = useState(null);
  const [autoSubmitModalOpen, setAutoSubmitModalOpen] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const sessionIdRef = useRef(null);
  const answersRef = useRef({});
  const isSubmittedRef = useRef(false);
  const lastViolationTsRef = useRef(0);
  const violationInFlightRef = useRef(false);
  const hasEnteredFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const debouncedSaveRef = useRef(null);

  sessionIdRef.current = sessionId;
  answersRef.current = answers;

  const exitFullscreenCleanly = useCallback(() => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const requestFullscreenNow = useCallback(async () => {
    if (!document.documentElement.requestFullscreen) {
      setNeedsFullscreenPrompt(false);
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
      hasEnteredFullscreenRef.current = true;
      setNeedsFullscreenPrompt(false);
    } catch {
      setNeedsFullscreenPrompt(true);
    }
  }, []);

  // ── Final Submit ───────────────────────────────────────
  const performFinalSubmit = useCallback(async (isTimeExpired = false) => {
    if (isSubmittedRef.current || !sessionIdRef.current) return;
    isSubmittedRef.current = true;
    setSubmitting(true);

    if (debouncedSaveRef.current) {
      clearTimeout(debouncedSaveRef.current);
      debouncedSaveRef.current = null;
    }

    const formattedResponses = Object.entries(answersRef.current).map(([qId, ans]) => ({
      questionId: Number(qId),
      selectedOption: ans?.selectedOption || null,
      subjectiveAnswer: ans?.subjectiveAnswer || null,
      codeLanguage: ans?.codeLanguage || null,
    }));

    try {
      await examService.submitExam(sessionIdRef.current, { responses: formattedResponses });
      message.success(isTimeExpired ? 'Time expired — exam submitted automatically.' : 'Exam submitted successfully!');
    } catch (e) {
      console.error('Failed to submit exam:', e);
      message.error(e.response?.data?.error || e.response?.data?.message || 'Submission encountered an error');
    } finally {
      setSubmitting(false);
      setSubmitModalOpen(false);
      exitFullscreenCleanly();
      navigate('/student');
    }
  }, [exitFullscreenCleanly, navigate]);

  // ── 1. Mount & Start / Resume Exam Session ─────────────
  useEffect(() => {
    let cancelled = false;
    const initExam = async () => {
      try {
        const res = await examService.startOrResumeSession(roundId);
        if (cancelled) return;
        const data = res.data;

        setSessionId(data.sessionId);
        sessionIdRef.current = data.sessionId;
        if (data.roundTitle) {
          setRoundTitle(data.roundTitle);
        }

        let loadedQuestions = data.questions || [];
        if (loadedQuestions.length === 0 && data.sessionId) {
          const qRes = await examService.getSessionQuestions(data.sessionId);
          loadedQuestions = Array.isArray(qRes.data) ? qRes.data : [];
        }
        setQuestions(loadedQuestions);

        // Hydrate saved answers on resume
        const hydratedAnswers = {};
        if (Array.isArray(data.savedResponses)) {
          data.savedResponses.forEach((r) => {
            if (r.questionId != null && (r.selectedOption || r.subjectiveAnswer)) {
              hydratedAnswers[r.questionId] = {
                selectedOption: r.selectedOption || null,
                subjectiveAnswer: r.subjectiveAnswer || null,
                codeLanguage: r.codeLanguage || null,
              };
            }
          });
        }
        setAnswers(hydratedAnswers);
        answersRef.current = hydratedAnswers;

        const initialViolations = (data.tabSwitchCount || 0) + (data.fullscreenExitCount || 0);
        setViolations(initialViolations);

        const durationMins = data.durationMinutes || navState.durationMinutes || 60;
        const startedMs = data.startedAt ? new Date(data.startedAt).getTime() : Date.now();
        const endMs = startedMs + durationMins * 60 * 1000;
        const remainingSecs = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
        setTimeLeft(remainingSecs);
        setLoading(false);

        if (remainingSecs <= 0) {
          performFinalSubmit(true);
          return;
        }

        if (document.fullscreenElement) {
          hasEnteredFullscreenRef.current = true;
          setNeedsFullscreenPrompt(false);
        } else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen()
            .then(() => {
              hasEnteredFullscreenRef.current = true;
              setNeedsFullscreenPrompt(false);
            })
            .catch(() => {
              setNeedsFullscreenPrompt(true);
            });
        }
      } catch (e) {
        if (cancelled) return;
        console.error('Failed to initialize exam session:', e);
        message.error(e.response?.data?.error || e.response?.data?.message || 'Unable to start exam session');
        navigate('/student');
      }
    };

    initExam();
    return () => {
      cancelled = true;
      if (debouncedSaveRef.current) {
        clearTimeout(debouncedSaveRef.current);
      }
    };
  }, [roundId, navigate, navState.durationMinutes, performFinalSubmit]);

  // ── 2. Live Countdown Timer ────────────────────────────
  useEffect(() => {
    if (loading || timeLeft === null || isSubmittedRef.current) return;
    if (timeLeft <= 0) {
      performFinalSubmit(true);
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(timer);
          performFinalSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [loading, timeLeft, performFinalSubmit]);

  // ── 3. Proctoring Listeners (Visibility & Fullscreen) ──
  const handleViolation = useCallback(async (eventType) => {
    if (!sessionIdRef.current || isSubmittedRef.current) return;

    const now = Date.now();
    if (violationInFlightRef.current || now - lastViolationTsRef.current < VIOLATION_COOLDOWN_MS) {
      return;
    }

    lastViolationTsRef.current = now;
    violationInFlightRef.current = true;

    try {
      const res = await examService.logViolation(
        sessionIdRef.current,
        eventType,
        `Detected at ${new Date().toISOString()}`
      );
      const data = res.data;
      setViolations(data.totalWarnings ?? 0);

      if (data.autoSubmitted) {
        isSubmittedRef.current = true;
        setWarningModal(null);
        setNeedsFullscreenPrompt(false);
        setAutoSubmitModalOpen(true);
        exitFullscreenCleanly();
      } else {
        setWarningModal({
          type: eventType,
          totalWarnings: data.totalWarnings,
          remaining: Math.max(0, MAX_STRIKES - (data.totalWarnings || 0)),
        });
      }
    } catch (e) {
      console.error('Failed to log proctoring violation:', e);
    } finally {
      violationInFlightRef.current = false;
    }
  }, [exitFullscreenCleanly]);

  useEffect(() => {
    if (loading) return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        handleViolation('TAB_SWITCHED');
      }
    };

    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        hasEnteredFullscreenRef.current = true;
        setNeedsFullscreenPrompt(false);
      } else if (hasEnteredFullscreenRef.current && !isSubmittedRef.current) {
        handleViolation('FULLSCREEN_EXIT');
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [loading, handleViolation]);

  // Reset console active case tab when switching questions
  useEffect(() => {
    setActiveCaseIdx(0);
  }, [currentIndex]);

  // ── 4. Save Response Helpers ───────────────────────────
  const persistResponse = useCallback(async (questionId, payload) => {
    if (!sessionIdRef.current || isSubmittedRef.current) return;
    setSaveState('saving');
    try {
      await examService.saveResponse(sessionIdRef.current, {
        questionId,
        selectedOption: payload?.selectedOption || null,
        subjectiveAnswer: payload?.subjectiveAnswer || null,
        codeLanguage: payload?.codeLanguage || null,
      });
      setSaveState('saved');
    } catch (e) {
      console.error('Failed to save response:', e);
      setSaveState('error');
    }
  }, []);

  const handleMcqSelect = (questionId, optionKey) => {
    const nextPayload = { selectedOption: optionKey, subjectiveAnswer: null, codeLanguage: null };
    setAnswers((prev) => ({ ...prev, [questionId]: nextPayload }));
    persistResponse(questionId, nextPayload);
  };

  const handleSubjectiveChange = (questionId, text) => {
    const nextPayload = { selectedOption: null, subjectiveAnswer: text, codeLanguage: null };
    setAnswers((prev) => ({ ...prev, [questionId]: nextPayload }));
    setSaveState('saving');

    if (debouncedSaveRef.current) {
      clearTimeout(debouncedSaveRef.current);
    }
    debouncedSaveRef.current = setTimeout(() => {
      persistResponse(questionId, nextPayload);
    }, 800);
  };

  const getCodingLanguage = (q) => answers[q.id]?.codeLanguage || 'python';

  const getCodingCode = (q) => {
    const saved = answers[q.id]?.subjectiveAnswer;
    if (saved !== undefined && saved !== null) {
      return saved;
    }
    if (q.starterCode && q.starterCode.trim() !== '') {
      return q.starterCode;
    }
    return DEFAULT_BOILERPLATE[getCodingLanguage(q)] || '';
  };

  const handleCodingChange = (questionId, code, language) => {
    const nextPayload = {
      selectedOption: null,
      subjectiveAnswer: code,
      codeLanguage: language,
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextPayload }));
    setSaveState('saving');

    if (debouncedSaveRef.current) {
      clearTimeout(debouncedSaveRef.current);
    }
    debouncedSaveRef.current = setTimeout(() => {
      persistResponse(questionId, nextPayload);
    }, 800);
  };

  const handleLanguageChange = (q, newLang) => {
    const prevLang = getCodingLanguage(q);
    const currentCode = getCodingCode(q);
    const isDefaultOrStarter =
      currentCode.trim() === ''
      || currentCode === (DEFAULT_BOILERPLATE[prevLang] || '')
      || (q.starterCode && currentCode === q.starterCode);

    const nextCode = isDefaultOrStarter
      ? (DEFAULT_BOILERPLATE[newLang] || '')
      : currentCode;

    const nextPayload = {
      selectedOption: null,
      subjectiveAnswer: nextCode,
      codeLanguage: newLang,
    };
    setAnswers((prev) => ({ ...prev, [q.id]: nextPayload }));
    persistResponse(q.id, nextPayload);
  };

  const handleResetCode = (q) => {
    const lang = getCodingLanguage(q);
    const template = (q.starterCode && q.starterCode.trim() !== '')
      ? q.starterCode
      : (DEFAULT_BOILERPLATE[lang] || '');
    const nextPayload = {
      selectedOption: null,
      subjectiveAnswer: template,
      codeLanguage: lang,
    };
    setAnswers((prev) => ({ ...prev, [q.id]: nextPayload }));
    persistResponse(q.id, nextPayload);
    message.info('Code reset to starter template');
  };

  const handleRunCode = async (q, useCustomInput = false) => {
    if (!sessionIdRef.current || !q) return;
    const language = getCodingLanguage(q);
    const sourceCode = getCodingCode(q);
    if (!sourceCode.trim()) {
      message.warning('Please write some code before running');
      return;
    }

    setRunningCode(true);
    setConsoleTab('results');
    setActiveCaseIdx(0);
    try {
      const res = await examService.runCode(sessionIdRef.current, {
        questionId: q.id,
        language,
        sourceCode,
        customInput: useCustomInput ? (customInputByQ[q.id] ?? '') : null,
      });
      setRunResultsByQ((prev) => ({ ...prev, [q.id]: res.data }));
      setSaveState('saved');
    } catch (e) {
      console.error('Code execution failed:', e);
      message.error(e.response?.data?.error || e.response?.data?.message || 'Failed to execute code');
    } finally {
      setRunningCode(false);
    }
  };

  const handleClearResponse = (questionId) => {
    if (debouncedSaveRef.current) {
      clearTimeout(debouncedSaveRef.current);
      debouncedSaveRef.current = null;
    }
    setAnswers((prev) => {
      const updated = { ...prev };
      delete updated[questionId];
      return updated;
    });
    persistResponse(questionId, { selectedOption: null, subjectiveAnswer: null, codeLanguage: null });
  };

  const toggleMarkForReview = (questionId) => {
    setMarkedForReview((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const isQuestionAnswered = (qId) => {
    const ans = answers[qId];
    return Boolean(ans && (ans.selectedOption || (ans.subjectiveAnswer && ans.subjectiveAnswer.trim())));
  };

  const formatTime = (secs) => {
    if (secs === null || secs === undefined) return '--:--';
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const rem = secs % 60;
    const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
  };

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#09090B',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        fontFamily: "'Inter', sans-serif",
      }}>
        <Spin size="large" />
        <div style={{ color: '#A1A1AA', fontSize: 14 }}>Initializing proctored exam session...</div>
      </div>
    );
  }

  const currentQ = questions[currentIndex];
  const answeredCount = questions.filter((q) => isQuestionAnswered(q.id)).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const timerUrgent = timeLeft !== null && timeLeft < 300;
  const currentSubjectiveText = currentQ ? (answers[currentQ.id]?.subjectiveAnswer || '') : '';
  const wordCount = currentSubjectiveText.trim()
    ? currentSubjectiveText.trim().split(/\s+/).length
    : 0;

  const isCoding = currentQ?.questionType === 'CODING';
  const currentCodingLang = currentQ ? getCodingLanguage(currentQ) : 'python';
  const currentMonacoLang = CODING_LANGUAGES.find((l) => l.value === currentCodingLang)?.monaco || 'python';
  const currentRunResult = currentQ ? runResultsByQ[currentQ.id] : null;
  const currentResultCases = currentRunResult?.results || [];
  const activeResultCase = currentResultCases[activeCaseIdx] || currentResultCases[0];

  const renderStatusPill = (overallStatus) => {
    const cfgMap = {
      ALL_PASSED: { color: '#34D399', bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(16, 185, 129, 0.35)', text: 'All Test Cases Passed' },
      PARTIAL: { color: '#FBBF24', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.35)', text: 'Partial Pass' },
      COMPILATION_ERROR: { color: '#F87171', bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.35)', text: 'Compilation Error' },
      RUNTIME_ERROR: { color: '#F87171', bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.35)', text: 'Runtime Error' },
    };
    const cfg = cfgMap[overallStatus] || cfgMap.PARTIAL;
    return (
      <span style={{
        color: cfg.color,
        background: cfg.bg,
        border: `1px solid ${cfg.border}`,
        borderRadius: 9999,
        padding: '3px 10px',
        fontSize: 11,
        fontWeight: 700,
      }}>
        {cfg.text}
      </span>
    );
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => {
        if (!e.target?.closest?.('.monaco-editor')) {
          e.preventDefault();
        }
      }}
      onCut={(e) => {
        if (!e.target?.closest?.('.monaco-editor')) {
          e.preventDefault();
        }
      }}
      onPaste={(e) => e.preventDefault()}
      style={{
        minHeight: '100vh',
        background: '#09090B',
        color: '#FAFAFA',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
      }}
    >
      {/* ── Sticky Top Exam Bar ──────────────────────────────── */}
      <header style={{
        position: 'sticky',
        top: 0,
        zIndex: 50,
        height: 64,
        background: '#09090B',
        borderBottom: '1px solid #27272A',
        padding: '0 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
      }}>
        {/* Left: Brand + Round */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            backgroundColor: '#18181B', border: '1px solid #27272A',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, fontSize: 18, color: '#3B82F6', flexShrink: 0,
          }}>
            R
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{
              color: '#FAFAFA', fontWeight: 700, fontSize: 15,
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>
              {roundTitle}
            </div>
            <div style={{ color: '#71717A', fontSize: 11 }}>
              Session #{sessionId} · Proctored Live Mode
            </div>
          </div>
        </div>

        {/* Center/Right: Timer, Strikes, Submit */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
          <span style={{ fontSize: 12, color: saveState === 'error' ? '#EF4444' : '#71717A' }}>
            {saveState === 'saving' && <><SyncOutlined spin style={{ marginRight: 5 }} />Saving...</>}
            {saveState === 'saved' && <span style={{ color: '#10B981' }}>Saved ✓</span>}
            {saveState === 'error' && 'Save failed'}
          </span>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 9999,
            background: violations > 0 ? 'rgba(239, 68, 68, 0.14)' : '#121216',
            border: `1px solid ${violations > 0 ? 'rgba(239, 68, 68, 0.45)' : '#27272A'}`,
            color: violations > 0 ? '#FCA5A5' : '#A1A1AA',
            fontSize: 12,
            fontWeight: 600,
          }}>
            <WarningOutlined style={{ color: violations > 0 ? '#EF4444' : '#71717A' }} />
            Violations: {violations} / {MAX_STRIKES}
          </div>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 14px',
            borderRadius: 8,
            background: timerUrgent ? 'rgba(239, 68, 68, 0.14)' : '#121216',
            border: `1px solid ${timerUrgent ? '#EF4444' : '#27272A'}`,
            color: timerUrgent ? '#EF4444' : '#FAFAFA',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 15,
            fontWeight: 700,
          }}>
            <ClockCircleOutlined />
            {formatTime(timeLeft)}
          </div>

          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={() => setSubmitModalOpen(true)}
            style={{
              background: '#2F80ED',
              borderColor: '#2F80ED',
              fontWeight: 600,
              borderRadius: 6,
              height: 36,
            }}
          >
            Submit Exam
          </Button>
        </div>
      </header>

      {/* ── Body: Question Workspace + Right Palette ─────────── */}
      <div style={{
        flex: 1,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 290px',
        gap: 20,
        padding: 20,
        maxWidth: 1600,
        width: '100%',
        margin: '0 auto',
      }}>
        {/* Main Question Card */}
        <div style={{
          background: '#121216',
          border: '1px solid #27272A',
          borderRadius: 12,
          padding: isCoding ? 20 : 28,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          minHeight: 560,
        }}>
          {currentQ ? (
            isCoding ? (
              /* ═══ LEETCODE-STYLE SPLIT IDE FOR CODING QUESTIONS ═══ */
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 40%) minmax(0, 60%)',
                gap: 18,
                flex: 1,
              }}>
                {/* Left Pane (40%): Problem Description + Sample Test Cases */}
                <div style={{
                  background: '#09090B',
                  border: '1px solid #27272A',
                  borderRadius: 10,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  maxHeight: 'calc(100vh - 200px)',
                  overflowY: 'auto',
                }}>
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: 14,
                    marginBottom: 16,
                    borderBottom: '1px solid #27272A',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>
                        Q{currentIndex + 1} / {questions.length}
                      </span>
                      <Tag
                        color="cyan"
                        icon={<CodeOutlined />}
                        style={{ borderRadius: 9999, fontSize: 11, fontWeight: 600, margin: 0 }}
                      >
                        CODING
                      </Tag>
                      <Tag
                        color="green"
                        style={{ borderRadius: 9999, fontSize: 11, fontWeight: 600, margin: 0 }}
                      >
                        +{currentQ.marks || 1} Marks
                      </Tag>
                    </div>

                    <Button
                      size="small"
                      icon={markedForReview[currentQ.id] ? <FlagFilled style={{ color: '#F59E0B' }} /> : <FlagOutlined />}
                      onClick={() => toggleMarkForReview(currentQ.id)}
                      style={{
                        background: markedForReview[currentQ.id] ? 'rgba(245, 158, 11, 0.14)' : '#18181B',
                        borderColor: markedForReview[currentQ.id] ? '#F59E0B' : '#27272A',
                        color: markedForReview[currentQ.id] ? '#FBBF24' : '#A1A1AA',
                        borderRadius: 6,
                        fontWeight: 500,
                      }}
                    >
                      {markedForReview[currentQ.id] ? 'Marked' : 'Review'}
                    </Button>
                  </div>

                  {/* Problem Prompt */}
                  <div style={{
                    fontSize: 14,
                    lineHeight: 1.7,
                    color: '#E4E4E7',
                    whiteSpace: 'pre-wrap',
                    marginBottom: 20,
                  }}>
                    {currentQ.questionText}
                  </div>

                  {/* Sample Test Cases */}
                  <div style={{ borderTop: '1px solid #27272A', paddingTop: 14 }}>
                    <div style={{
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#A1A1AA',
                      marginBottom: 10,
                    }}>
                      Sample Test Cases
                    </div>
                    {Array.isArray(currentQ.sampleTestCases) && currentQ.sampleTestCases.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {currentQ.sampleTestCases.map((tc, idx) => (
                          <div
                            key={idx}
                            style={{
                              background: '#121216',
                              border: '1px solid #27272A',
                              borderRadius: 8,
                              padding: 12,
                            }}
                          >
                            <div style={{ color: '#FAFAFA', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                              Example {idx + 1}
                            </div>
                            <div style={{ marginBottom: 8 }}>
                              <div style={{ color: '#71717A', fontSize: 10, textTransform: 'uppercase', fontWeight: 600 }}>
                                Input (stdin)
                              </div>
                              <pre style={{
                                margin: '4px 0 0',
                                padding: '6px 8px',
                                background: '#09090B',
                                border: '1px solid #27272A',
                                borderRadius: 6,
                                color: '#E4E4E7',
                                fontFamily: "'JetBrains Mono', monospace",
                                fontSize: 12,
                                whiteSpace: 'pre-wrap',
                              }}>
                                {tc.input || '(empty)'}
                              </pre>
                            </div>
                            <div>
                              <div style={{ color: '#71717A', fontSize: 10, textTransform: 'uppercase', fontWeight: 600 }}>
                                Expected Output
                              </div>
                              <pre style={{
                                margin: '4px 0 0',
                                padding: '6px 8px',
                                background: '#09090B',
                                border: '1px solid #27272A',
                                borderRadius: 6,
                                color: '#34D399',
                                fontFamily: "'JetBrains Mono', monospace",
                                fontSize: 12,
                                whiteSpace: 'pre-wrap',
                              }}>
                                {tc.expectedOutput || ''}
                              </pre>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ color: '#71717A', fontSize: 12 }}>
                        No public sample test cases. Use Custom Input to test your solution.
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Pane (60%): Toolbar + Monaco Editor + Test Console */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
                  {/* Editor Toolbar */}
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#09090B',
                    border: '1px solid #27272A',
                    borderRadius: 8,
                    padding: '8px 12px',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}>
                    <Space size={10}>
                      <Select
                        value={currentCodingLang}
                        onChange={(val) => handleLanguageChange(currentQ, val)}
                        style={{ width: 150 }}
                        className="dark-select"
                        popupClassName="dark-dropdown"
                        options={CODING_LANGUAGES.map((l) => ({ value: l.value, label: l.label }))}
                      />
                      <Button
                        size="small"
                        icon={<ReloadOutlined />}
                        onClick={() => handleResetCode(currentQ)}
                        style={{
                          background: '#18181B',
                          borderColor: '#27272A',
                          color: '#A1A1AA',
                          borderRadius: 6,
                          height: 32,
                        }}
                      >
                        Reset Code
                      </Button>
                    </Space>

                    <Button
                      type="primary"
                      icon={<PlayCircleOutlined />}
                      loading={runningCode}
                      onClick={() => handleRunCode(currentQ, false)}
                      style={{
                        background: '#10B981',
                        borderColor: '#10B981',
                        fontWeight: 600,
                        borderRadius: 6,
                        height: 32,
                      }}
                    >
                      Run Code
                    </Button>
                  </div>

                  {/* Monaco Code Editor */}
                  <div style={{
                    border: '1px solid #27272A',
                    borderRadius: 8,
                    overflow: 'hidden',
                    background: '#1e1e1e',
                  }}>
                    <Editor
                      height="360px"
                      theme="vs-dark"
                      language={currentMonacoLang}
                      value={getCodingCode(currentQ)}
                      onChange={(val) => handleCodingChange(currentQ.id, val ?? '', currentCodingLang)}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 14,
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        tabSize: 4,
                        wordWrap: 'on',
                      }}
                    />
                  </div>

                  {/* Bottom Console / Test Results Panel */}
                  <div style={{
                    background: '#09090B',
                    border: '1px solid #27272A',
                    borderRadius: 8,
                    padding: '10px 14px',
                  }}>
                    <Tabs
                      activeKey={consoleTab}
                      onChange={setConsoleTab}
                      className="dark-console-tabs"
                      items={[
                        {
                          key: 'results',
                          label: (
                            <span style={{ fontSize: 12, fontWeight: 600 }}>
                              Test Results
                              {currentRunResult && (
                                <span style={{
                                  marginLeft: 8,
                                  color: currentRunResult.passedCount === currentRunResult.totalCount ? '#34D399' : '#FBBF24',
                                }}>
                                  ({currentRunResult.passedCount}/{currentRunResult.totalCount})
                                </span>
                              )}
                            </span>
                          ),
                          children: runningCode ? (
                            <div style={{ padding: '18px 0', textAlign: 'center', color: '#A1A1AA', fontSize: 13 }}>
                              <Spin size="small" style={{ marginRight: 8 }} />
                              Executing code against test cases...
                            </div>
                          ) : !currentRunResult ? (
                            <div style={{ padding: '12px 0', color: '#71717A', fontSize: 12 }}>
                              Click <strong style={{ color: '#34D399' }}>Run Code</strong> to run against sample test cases, or switch to Custom Input.
                            </div>
                          ) : (
                            <div>
                              <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                marginBottom: 12,
                                flexWrap: 'wrap',
                                gap: 8,
                              }}>
                                <Space size={10}>
                                  {renderStatusPill(currentRunResult.overallStatus)}
                                  <span style={{ color: '#A1A1AA', fontSize: 12, fontWeight: 600 }}>
                                    Passed {currentRunResult.passedCount} / {currentRunResult.totalCount}
                                  </span>
                                </Space>
                                <Space size={6} wrap>
                                  {currentResultCases.map((rc, idx) => (
                                    <Button
                                      key={idx}
                                      size="small"
                                      onClick={() => setActiveCaseIdx(idx)}
                                      icon={
                                        rc.passed
                                          ? <CheckCircleOutlined style={{ color: '#10B981' }} />
                                          : <CloseCircleOutlined style={{ color: '#EF4444' }} />
                                      }
                                      style={{
                                        background: idx === activeCaseIdx ? '#18181B' : 'transparent',
                                        borderColor: idx === activeCaseIdx ? '#3B82F6' : '#27272A',
                                        color: '#FAFAFA',
                                        borderRadius: 6,
                                        fontSize: 11,
                                      }}
                                    >
                                      Case {idx + 1}
                                    </Button>
                                  ))}
                                </Space>
                              </div>

                              {activeResultCase && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  {(activeResultCase.compileOutput || activeResultCase.stderr) && (
                                    <div style={{
                                      background: 'rgba(239, 68, 68, 0.12)',
                                      border: '1px solid rgba(239, 68, 68, 0.35)',
                                      borderRadius: 6,
                                      padding: 10,
                                    }}>
                                      <div style={{ color: '#F87171', fontSize: 11, fontWeight: 700, marginBottom: 4 }}>
                                        {activeResultCase.compileOutput ? 'Compilation Error' : 'Runtime Error'} ({activeResultCase.status})
                                      </div>
                                      <pre style={{
                                        margin: 0,
                                        color: '#FCA5A5',
                                        fontFamily: "'JetBrains Mono', monospace",
                                        fontSize: 12,
                                        whiteSpace: 'pre-wrap',
                                      }}>
                                        {activeResultCase.compileOutput || activeResultCase.stderr}
                                      </pre>
                                    </div>
                                  )}

                                  <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: activeResultCase.expectedOutput !== null && activeResultCase.expectedOutput !== undefined
                                      ? '1fr 1fr 1fr'
                                      : '1fr 1fr',
                                    gap: 8,
                                  }}>
                                    <div>
                                      <div style={{ color: '#71717A', fontSize: 10, textTransform: 'uppercase', fontWeight: 600 }}>
                                        Input
                                      </div>
                                      <pre style={{
                                        margin: '4px 0 0', padding: 8, borderRadius: 6,
                                        background: '#121216', border: '1px solid #27272A',
                                        color: '#E4E4E7', fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
                                        whiteSpace: 'pre-wrap',
                                      }}>
                                        {activeResultCase.input || '(empty)'}
                                      </pre>
                                    </div>

                                    {activeResultCase.expectedOutput !== null && activeResultCase.expectedOutput !== undefined && (
                                      <div>
                                        <div style={{ color: '#71717A', fontSize: 10, textTransform: 'uppercase', fontWeight: 600 }}>
                                          Expected Output
                                        </div>
                                        <pre style={{
                                          margin: '4px 0 0', padding: 8, borderRadius: 6,
                                          background: '#121216', border: '1px solid #27272A',
                                          color: '#34D399', fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
                                          whiteSpace: 'pre-wrap',
                                        }}>
                                          {activeResultCase.expectedOutput}
                                        </pre>
                                      </div>
                                    )}

                                    <div>
                                      <div style={{ color: '#71717A', fontSize: 10, textTransform: 'uppercase', fontWeight: 600 }}>
                                        Actual Output {activeResultCase.time ? `(${activeResultCase.time}s)` : ''}
                                      </div>
                                      <pre style={{
                                        margin: '4px 0 0', padding: 8, borderRadius: 6,
                                        background: '#121216',
                                        border: `1px solid ${activeResultCase.passed ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
                                        color: activeResultCase.passed ? '#34D399' : '#FCA5A5',
                                        fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
                                        whiteSpace: 'pre-wrap',
                                      }}>
                                        {activeResultCase.actualOutput ?? '(no output)'}
                                      </pre>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          ),
                        },
                        {
                          key: 'custom',
                          label: <span style={{ fontSize: 12, fontWeight: 600 }}>Custom Input</span>,
                          children: (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                              <TextArea
                                rows={3}
                                value={customInputByQ[currentQ.id] ?? ''}
                                onChange={(e) =>
                                  setCustomInputByQ((prev) => ({ ...prev, [currentQ.id]: e.target.value }))
                                }
                                placeholder="Enter custom stdin input to test your code..."
                                className="exam-textarea"
                                style={{
                                  background: '#121216',
                                  border: '1px solid #27272A',
                                  color: '#FAFAFA',
                                  borderRadius: 6,
                                  fontFamily: "'JetBrains Mono', monospace",
                                  fontSize: 12,
                                  userSelect: 'text',
                                }}
                              />
                              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                <Button
                                  size="small"
                                  type="primary"
                                  icon={<PlayCircleOutlined />}
                                  loading={runningCode}
                                  onClick={() => handleRunCode(currentQ, true)}
                                  style={{
                                    background: '#2F80ED',
                                    borderColor: '#2F80ED',
                                    fontWeight: 600,
                                    borderRadius: 6,
                                  }}
                                >
                                  Run with Custom Input
                                </Button>
                              </div>
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* ═══ MCQ & SUBJECTIVE WORKSPACE (UNCHANGED) ═══ */
              <div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingBottom: 18,
                  marginBottom: 22,
                  borderBottom: '1px solid #27272A',
                  flexWrap: 'wrap',
                  gap: 12,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: '#FAFAFA' }}>
                      Question {currentIndex + 1} of {questions.length}
                    </span>
                    <Tag
                      color={currentQ.questionType === 'MCQ' ? 'blue' : 'purple'}
                      style={{ borderRadius: 9999, fontSize: 11, fontWeight: 600, margin: 0 }}
                    >
                      {currentQ.questionType || 'MCQ'}
                    </Tag>
                    <Tag
                      color="green"
                      style={{ borderRadius: 9999, fontSize: 11, fontWeight: 600, margin: 0 }}
                    >
                      +{currentQ.marks || 1} Marks
                    </Tag>
                  </div>

                  <Button
                    size="small"
                    icon={markedForReview[currentQ.id] ? <FlagFilled style={{ color: '#F59E0B' }} /> : <FlagOutlined />}
                    onClick={() => toggleMarkForReview(currentQ.id)}
                    style={{
                      background: markedForReview[currentQ.id] ? 'rgba(245, 158, 11, 0.14)' : '#18181B',
                      borderColor: markedForReview[currentQ.id] ? '#F59E0B' : '#27272A',
                      color: markedForReview[currentQ.id] ? '#FBBF24' : '#A1A1AA',
                      borderRadius: 6,
                      fontWeight: 500,
                    }}
                  >
                    {markedForReview[currentQ.id] ? 'Marked for Review' : 'Mark for Review'}
                  </Button>
                </div>

                <div style={{
                  fontSize: 16,
                  lineHeight: 1.65,
                  color: '#FAFAFA',
                  fontWeight: 500,
                  marginBottom: 24,
                  whiteSpace: 'pre-wrap',
                }}>
                  {currentQ.questionText}
                </div>

                {currentQ.questionType === 'MCQ' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {[
                      { key: 'A', text: currentQ.optionA },
                      { key: 'B', text: currentQ.optionB },
                      { key: 'C', text: currentQ.optionC },
                      { key: 'D', text: currentQ.optionD },
                    ]
                      .filter((opt) => opt.text !== null && opt.text !== undefined && opt.text !== '')
                      .map((opt) => {
                        const selected = answers[currentQ.id]?.selectedOption === opt.key;
                        return (
                          <div
                            key={opt.key}
                            onClick={() => handleMcqSelect(currentQ.id, opt.key)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 14,
                              padding: '14px 18px',
                              borderRadius: 8,
                              cursor: 'pointer',
                              background: selected ? 'rgba(59, 130, 246, 0.14)' : '#18181B',
                              border: `1px solid ${selected ? '#3B82F6' : '#27272A'}`,
                              boxShadow: selected ? '0 0 0 1px rgba(59, 130, 246, 0.35)' : 'none',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <div style={{
                              width: 28,
                              height: 28,
                              borderRadius: 6,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: 13,
                              flexShrink: 0,
                              background: selected ? '#3B82F6' : '#27272A',
                              color: selected ? '#FFFFFF' : '#A1A1AA',
                            }}>
                              {opt.key}
                            </div>
                            <span style={{
                              color: selected ? '#FFFFFF' : '#E4E4E7',
                              fontSize: 14,
                              lineHeight: 1.5,
                            }}>
                              {opt.text}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <div>
                    <TextArea
                      rows={8}
                      value={currentSubjectiveText}
                      onChange={(e) => handleSubjectiveChange(currentQ.id, e.target.value)}
                      placeholder="Write your answer clearly here..."
                      className="exam-textarea"
                      style={{
                        background: '#09090B',
                        border: '1px solid #27272A',
                        color: '#FAFAFA',
                        borderRadius: 8,
                        padding: 14,
                        fontSize: 14,
                        lineHeight: 1.6,
                        userSelect: 'text',
                      }}
                    />
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginTop: 8,
                      color: '#71717A',
                      fontSize: 12,
                    }}>
                      <span>{wordCount} words · {currentSubjectiveText.length} characters</span>
                      <span>
                        {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved ✓' : 'Auto-saves as you type'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : (
            <div style={{ color: '#71717A', textAlign: 'center', padding: 48 }}>
              No questions configured for this round.
            </div>
          )}

          {/* Footer Navigation */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: 18,
            marginTop: 20,
            borderTop: '1px solid #27272A',
          }}>
            <Space>
              <Button
                icon={<LeftOutlined />}
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                style={{
                  background: '#18181B',
                  borderColor: '#27272A',
                  color: currentIndex === 0 ? '#52525B' : '#FAFAFA',
                  borderRadius: 6,
                }}
              >
                Previous
              </Button>
              {currentQ && (
                <Button
                  icon={<ClearOutlined />}
                  onClick={() => handleClearResponse(currentQ.id)}
                  style={{
                    background: '#18181B',
                    borderColor: '#27272A',
                    color: '#A1A1AA',
                    borderRadius: 6,
                  }}
                >
                  Clear Response
                </Button>
              )}
            </Space>

            {currentIndex < questions.length - 1 ? (
              <Button
                type="primary"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                style={{
                  background: '#2F80ED',
                  borderColor: '#2F80ED',
                  fontWeight: 600,
                  borderRadius: 6,
                }}
              >
                Save &amp; Next <RightOutlined />
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                onClick={() => setSubmitModalOpen(true)}
                style={{
                  background: '#10B981',
                  borderColor: '#10B981',
                  fontWeight: 600,
                  borderRadius: 6,
                }}
              >
                Review &amp; Submit
              </Button>
            )}
          </div>
        </div>

        {/* Right Sidebar: Question Palette */}
        <aside style={{
          background: '#121216',
          border: '1px solid #27272A',
          borderRadius: 12,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          height: 'fit-content',
          position: 'sticky',
          top: 88,
        }}>
          <div>
            <div style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#A1A1AA',
              marginBottom: 14,
            }}>
              Question Palette
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              gap: 8,
              marginBottom: 22,
            }}>
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isMarked = Boolean(markedForReview[q.id]);
                const isAnswered = isQuestionAnswered(q.id);

                let bg = '#18181B';
                let border = '#27272A';
                let color = '#A1A1AA';

                if (isCurrent) {
                  bg = '#2563EB';
                  border = '#3B82F6';
                  color = '#FFFFFF';
                } else if (isMarked) {
                  bg = 'rgba(245, 158, 11, 0.2)';
                  border = '#F59E0B';
                  color = '#FBBF24';
                } else if (isAnswered) {
                  bg = 'rgba(16, 185, 129, 0.18)';
                  border = '#10B981';
                  color = '#34D399';
                }

                return (
                  <button
                    key={q.id || idx}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    style={{
                      height: 38,
                      borderRadius: 6,
                      background: bg,
                      border: `1px solid ${border}`,
                      color,
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div style={{
              borderTop: '1px solid #27272A',
              paddingTop: 14,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              fontSize: 11,
              color: '#A1A1AA',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: '#10B981', display: 'inline-block' }} />
                Answered ({answeredCount})
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: '#F59E0B', display: 'inline-block' }} />
                Review ({Object.values(markedForReview).filter(Boolean).length})
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: '#3B82F6', display: 'inline-block' }} />
                Current
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: '#27272A', display: 'inline-block' }} />
                Unanswered ({unansweredCount})
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* ── Fullscreen Required Overlay ──────────────────────── */}
      {needsFullscreenPrompt && !autoSubmitModalOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 200,
          background: 'rgba(9, 9, 11, 0.92)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}>
          <div style={{
            maxWidth: 440,
            width: '100%',
            background: '#121216',
            border: '1px solid #27272A',
            borderRadius: 12,
            padding: 28,
            textAlign: 'center',
          }}>
            <FullscreenOutlined style={{ fontSize: 36, color: '#3B82F6', marginBottom: 14 }} />
            <h3 style={{ margin: '0 0 8px', color: '#FAFAFA', fontSize: 18, fontWeight: 700 }}>
              Fullscreen Mode Required
            </h3>
            <p style={{ margin: '0 0 22px', color: '#A1A1AA', fontSize: 13, lineHeight: 1.6 }}>
              This proctored assessment must be completed in fullscreen mode. Click below to enter fullscreen and continue.
            </p>
            <Button
              type="primary"
              size="large"
              icon={<FullscreenOutlined />}
              onClick={requestFullscreenNow}
              style={{
                background: '#2F80ED',
                borderColor: '#2F80ED',
                fontWeight: 600,
                borderRadius: 8,
                width: '100%',
              }}
            >
              Enter Fullscreen to Continue
            </Button>
          </div>
        </div>
      )}

      {/* ── Strike 1 / 2 Blocking Warning Modal ──────────────── */}
      <Modal
        open={Boolean(warningModal)}
        closable={false}
        maskClosable={false}
        footer={null}
        width={460}
        className="dark-modal"
        title={
          <span style={{ color: '#FBBF24', fontWeight: 700, fontSize: 16 }}>
            <WarningOutlined style={{ marginRight: 8 }} />
            Proctoring Warning ({warningModal?.totalWarnings} / {MAX_STRIKES})
          </span>
        }
      >
        <div style={{ color: '#A1A1AA', fontSize: 13, lineHeight: 1.65, margin: '10px 0 20px' }}>
          <p style={{ margin: '0 0 10px', color: '#FAFAFA' }}>
            {warningModal?.type === 'TAB_SWITCHED'
              ? 'You navigated away from the exam tab.'
              : 'You exited fullscreen mode during an active assessment.'}
          </p>
          <p style={{ margin: 0 }}>
            You have <strong style={{ color: '#FBBF24' }}>{warningModal?.remaining}</strong>{' '}
            remaining {warningModal?.remaining === 1 ? 'strike' : 'strikes'} before your exam is automatically submitted.
          </p>
        </div>
        <Button
          type="primary"
          icon={<FullscreenOutlined />}
          onClick={async () => {
            setWarningModal(null);
            await requestFullscreenNow();
          }}
          style={{
            background: '#2F80ED',
            borderColor: '#2F80ED',
            fontWeight: 600,
            width: '100%',
            height: 40,
            borderRadius: 6,
          }}
        >
          Return to Fullscreen
        </Button>
      </Modal>

      {/* ── Strike 3 Auto-Submit Modal ───────────────────────── */}
      <Modal
        open={autoSubmitModalOpen}
        closable={false}
        maskClosable={false}
        footer={null}
        width={460}
        className="dark-modal"
        title={
          <span style={{ color: '#EF4444', fontWeight: 700, fontSize: 16 }}>
            Exam Auto-Submitted (3 Proctoring Violations)
          </span>
        }
      >
        <p style={{ color: '#A1A1AA', fontSize: 13, lineHeight: 1.65, margin: '10px 0 20px' }}>
          Your exam session has been locked and automatically submitted because the maximum limit of 3 proctoring violations was reached. All saved responses have been recorded.
        </p>
        <Button
          type="primary"
          danger
          onClick={() => {
            setAutoSubmitModalOpen(false);
            exitFullscreenCleanly();
            navigate('/student');
          }}
          style={{ width: '100%', height: 40, fontWeight: 600, borderRadius: 6 }}
        >
          Return to Student Console
        </Button>
      </Modal>

      {/* ── Submit Confirmation Modal ────────────────────────── */}
      <Modal
        open={submitModalOpen}
        onCancel={() => setSubmitModalOpen(false)}
        footer={null}
        width={460}
        className="dark-modal"
        title={<span style={{ color: '#FAFAFA', fontWeight: 700, fontSize: 17 }}>Submit Assessment?</span>}
      >
        <div style={{ margin: '12px 0 20px' }}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
            marginBottom: 14,
          }}>
            <div style={{ background: '#18181B', border: '1px solid #27272A', borderRadius: 8, padding: 14 }}>
              <div style={{ color: '#71717A', fontSize: 11, fontWeight: 600, textTransform: 'uppercase' }}>Answered</div>
              <div style={{ color: '#10B981', fontSize: 24, fontWeight: 800, marginTop: 4 }}>{answeredCount}</div>
            </div>
            <div style={{ background: '#18181B', border: '1px solid #27272A', borderRadius: 8, padding: 14 }}>
              <div style={{ color: '#71717A', fontSize: 11, fontWeight: 600, textTransform: 'uppercase' }}>Unanswered</div>
              <div style={{ color: '#F59E0B', fontSize: 24, fontWeight: 800, marginTop: 4 }}>{unansweredCount}</div>
            </div>
          </div>
          <p style={{ color: '#A1A1AA', fontSize: 13, margin: 0 }}>
            Once submitted, you cannot modify your answers or re-enter this round.
          </p>
        </div>
        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
          <Button
            onClick={() => setSubmitModalOpen(false)}
            style={{ background: '#18181B', borderColor: '#27272A', color: '#A1A1AA', borderRadius: 6 }}
          >
            Continue Exam
          </Button>
          <Button
            type="primary"
            loading={submitting}
            onClick={() => performFinalSubmit(false)}
            style={{ background: '#2F80ED', borderColor: '#2F80ED', fontWeight: 600, borderRadius: 6 }}
          >
            Confirm Submit
          </Button>
        </Space>
      </Modal>

      <style>{`
        .monaco-editor, .monaco-editor * {
          user-select: text !important;
        }
        .exam-textarea::placeholder {
          color: #71717A !important;
        }
        .dark-select .ant-select-selector {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
        }
        .dark-select .ant-select-arrow {
          color: #71717A !important;
        }
        .dark-dropdown {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          border-radius: 6px !important;
        }
        .dark-dropdown .ant-select-item {
          color: #A1A1AA !important;
        }
        .dark-dropdown .ant-select-item-option-active {
          background: #18181B !important;
        }
        .dark-dropdown .ant-select-item-option-selected {
          background: rgba(37, 99, 235, 0.14) !important;
          color: #60A5FA !important;
          font-weight: 600 !important;
        }
        .dark-console-tabs .ant-tabs-nav::before {
          border-bottom-color: #27272A !important;
        }
        .dark-console-tabs .ant-tabs-tab {
          color: #71717A !important;
          padding: 6px 0 !important;
        }
        .dark-console-tabs .ant-tabs-tab-active .ant-tabs-tab-btn {
          color: #FAFAFA !important;
        }
        .dark-console-tabs .ant-tabs-ink-bar {
          background: #3B82F6 !important;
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
        .ant-modal-mask {
          background: rgba(0, 0, 0, 0.72) !important;
          backdrop-filter: blur(5px) !important;
        }
        .ant-modal-close {
          color: #71717A !important;
        }
        .ant-message-notice-content {
          background: #121216 !important;
          border: 1px solid #27272A !important;
          color: #FAFAFA !important;
          border-radius: 6px !important;
        }
      `}</style>
    </div>
  );
};

export default ExamEngine;
