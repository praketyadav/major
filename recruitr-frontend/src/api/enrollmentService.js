import axiosInstance from './axiosInstance';

const enrollmentService = {
  /**
   * Get all drives assigned to a college
   * @param {number} collegeId
   */
  getAssignedDrives: (collegeId) =>
    axiosInstance.get(`/api/v1/enrollment/college/${collegeId}/drives`),

  /**
   * Get all students belonging to a college
   * @param {number} collegeId
   */
  getCollegeStudents: (collegeId) =>
    axiosInstance.get(`/api/v1/users/college/${collegeId}`),

  /**
   * Register a new student account
   * @param {Object} studentData - { sapId, name, email, password, role: 'STUDENT', collegeId }
   */
  registerStudent: (studentData) =>
    axiosInstance.post('/api/v1/auth/register', studentData),

  /**
   * Enroll a single student in a drive round
   * @param {number} driveId
   * @param {Object} payload - { studentId, roundId, driveId? }
   */
  enrollSingleStudent: (driveId, payload) =>
    axiosInstance.post(`/api/v1/enrollment/drive/${Number(driveId)}/students`, {
      studentId: Number(payload.studentId),
      driveId: Number(payload.driveId ?? driveId),
      roundId: Number(payload.roundId),
    }),

  /**
   * Bulk enroll students via CSV upload
   * @param {number} driveId
   * @param {number} roundId
   * @param {File} file - CSV file
   */
  bulkEnrollStudents: (driveId, roundId, file) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('roundId', roundId);
    return axiosInstance.post(
      `/api/v1/enrollment/drive/${driveId}/students/bulk`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
  },

  /**
   * Get all enrolled students for a drive
   * @param {number} driveId
   */
  getEnrolledStudentsByDrive: (driveId) =>
    axiosInstance.get(`/api/v1/enrollment/drive/${driveId}/students`),

  /**
   * Assign a college to a drive
   * @param {number} driveId
   * @param {number} collegeId
   */
  assignCollegeToDrive: (driveId, collegeId) =>
    axiosInstance.post(`/api/v1/enrollment/drive/${driveId}/college/${collegeId}`),
};

export default enrollmentService;
