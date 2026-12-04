import axiosInstance from './axiosInstance';

const examService = {
  /**
   * Get all round enrollments for the logged-in student
   * @param {number} studentId
   */
  getMyEnrollments: (studentId) =>
    axiosInstance.get(`/api/v1/enrollment/student/${studentId}`),

  /**
   * Get all exam sessions for the logged-in student
   */
  getMySessions: () =>
    axiosInstance.get('/api/v1/exam/my-sessions'),

  /**
   * Get drive details by driveId
   * @param {number} driveId
   */
  getDriveDetails: (driveId) =>
    axiosInstance.get(`/api/v1/drives/${driveId}`),

  /**
   * Get all rounds for a drive
   * @param {number} driveId
   */
  getRoundDetails: (driveId) =>
    axiosInstance.get(`/api/v1/drives/${driveId}/rounds`),

  /**
   * Start a new exam session or resume an existing IN_PROGRESS session
   * @param {number} roundId
   */
  startOrResumeSession: (roundId) =>
    axiosInstance.post('/api/v1/exam/start', { roundId: Number(roundId) }),

  /**
   * Fetch deterministically shuffled questions for an active session
   * @param {number} sessionId
   */
  getSessionQuestions: (sessionId) =>
    axiosInstance.get(`/api/v1/exam/session/${sessionId}/questions`),

  /**
   * Upsert a single student response while the session is IN_PROGRESS
   * @param {number} sessionId
   * @param {Object} payload - { questionId, selectedOption, subjectiveAnswer }
   */
  saveResponse: (sessionId, payload) =>
    axiosInstance.post(`/api/v1/exam/session/${sessionId}/response`, payload),

  /**
   * Log a proctoring violation (TAB_SWITCHED or FULLSCREEN_EXIT)
   * @param {number} sessionId
   * @param {string} eventType
   * @param {string} [metadata]
   */
  logViolation: (sessionId, eventType, metadata) =>
    axiosInstance.post(`/api/v1/exam/session/${sessionId}/warning`, {
      eventType,
      warningType: eventType,
      metadata: metadata || null,
    }),

  /**
   * Run code for a CODING question against visible sample test cases or custom stdin
   * @param {number} sessionId
   * @param {Object} payload - { questionId, language, sourceCode, customInput? }
   */
  runCode: (sessionId, payload) =>
    axiosInstance.post(`/api/v1/exam/session/${sessionId}/run`, payload),

  /**
   * Submit the exam session
   * @param {number} sessionId
   * @param {Object} [payload] - { responses?: Array }
   */
  submitExam: (sessionId, payload = { responses: [] }) =>
    axiosInstance.post(`/api/v1/exam/session/${sessionId}/submit`, payload),
};

export default examService;
