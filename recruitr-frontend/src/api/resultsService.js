import axiosInstance from './axiosInstance';

export const getRoundResults = async (roundId) => {
  const response = await axiosInstance.get(`/api/v1/results/round/${roundId}`);
  return response.data;
};

export const getResultReviewDetails = async (resultId) => {
  const response = await axiosInstance.get(`/api/v1/results/${resultId}/responses`);
  return response.data;
};

export const submitSubjectiveReview = async (resultId, reviews) => {
  const response = await axiosInstance.post(`/api/v1/results/${resultId}/review`, reviews);
  return response.data;
};

export const finalizeRoundResults = async (roundId) => {
  const response = await axiosInstance.post(`/api/v1/results/round/${roundId}/finalize`);
  return response.data;
};

export const releaseAnswerKey = async (roundId) => {
  const response = await axiosInstance.post(`/api/v1/results/round/${roundId}/release-key`);
  return response.data;
};

export const getMyResults = async (studentId) => {
  const response = await axiosInstance.get(`/api/v1/results/student/${studentId}`);
  return response.data;
};

export const getAnswerKey = async (resultId) => {
  const response = await axiosInstance.get(`/api/v1/results/${resultId}/answer-key`);
  return response.data;
};

export const getCollegeAnalytics = async (driveId) => {
  const params = driveId != null && driveId !== '' ? { driveId } : {};
  const response = await axiosInstance.get('/api/v1/results/analytics/college', { params });
  return response.data;
};

export const getPlatformAnalytics = async () => {
  const response = await axiosInstance.get('/api/v1/results/analytics/platform');
  return response.data;
};

export const getNotifications = async () => {
  const response = await axiosInstance.get('/api/v1/notifications');
  return response.data;
};

export const markNotificationRead = async (id) => {
  const response = await axiosInstance.put(`/api/v1/notifications/${id}/read`);
  return response.data;
};

export const markAllNotificationsRead = async () => {
  const response = await axiosInstance.put('/api/v1/notifications/read-all');
  return response.data;
};

export const resultsService = {
  getRoundResults,
  getResultReviewDetails,
  submitSubjectiveReview,
  finalizeRoundResults,
  releaseAnswerKey,
  getMyResults,
  getAnswerKey,
  getCollegeAnalytics,
  getPlatformAnalytics,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};

export default resultsService;
