import React, { useEffect, useState, useCallback } from 'react';
import { Badge, Popover, Button } from 'antd';
import { BellOutlined, CheckOutlined } from '@ant-design/icons';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../api/resultsService';

const formatRelativeTime = (isoString) => {
  if (!isoString) return '';
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString();
};

const NotificationBell = () => {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const data = await getNotifications();
      setNotifications(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load notifications:', e);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const handleOpenChange = (visible) => {
    setOpen(visible);
    if (visible) {
      fetchNotifications();
    }
  };

  const isUnread = (n) => !(n.isRead ?? n.read);

  const handleMarkRead = async (item) => {
    if (!isUnread(item)) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, isRead: true, read: true } : n))
    );
    try {
      await markNotificationRead(item.id);
    } catch (e) {
      console.error('Failed to mark notification read:', e);
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    if (notifications.every((n) => !isUnread(n))) return;
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, isRead: true, read: true }))
    );
    try {
      await markAllNotificationsRead();
    } catch (e) {
      console.error('Failed to mark all notifications read:', e);
      fetchNotifications();
    }
  };

  const unreadCount = notifications.filter(isUnread).length;

  const content = (
    <div style={{ width: 340, color: '#FAFAFA' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: 10,
        marginBottom: 8,
        borderBottom: '1px solid #27272A',
      }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: '#FAFAFA' }}>
          Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
        </span>
        {unreadCount > 0 && (
          <Button
            type="link"
            size="small"
            icon={<CheckOutlined />}
            onClick={handleMarkAllRead}
            style={{ color: '#60A5FA', fontSize: 12, padding: 0, height: 'auto' }}
          >
            Mark all read
          </Button>
        )}
      </div>

      <div style={{ maxHeight: 400, overflowY: 'auto', paddingRight: 2 }}>
        {notifications.length === 0 ? (
          <div style={{
            padding: '28px 12px',
            textAlign: 'center',
            color: '#71717A',
            fontSize: 13,
          }}>
            No notifications
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {notifications.map((item) => {
              const unread = isUnread(item);
              return (
                <div
                  key={item.id}
                  onClick={() => handleMarkRead(item)}
                  style={{
                    cursor: unread ? 'pointer' : 'default',
                    background: unread ? 'rgba(59, 130, 246, 0.08)' : '#09090B',
                    border: `1px solid ${unread ? 'rgba(59, 130, 246, 0.25)' : '#27272A'}`,
                    borderRadius: 8,
                    padding: '10px 12px',
                    transition: 'background 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      {unread && (
                        <span style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          backgroundColor: '#3B82F6',
                          flexShrink: 0,
                        }} />
                      )}
                      <span style={{
                        color: '#FAFAFA',
                        fontSize: 13,
                        fontWeight: unread ? 700 : 500,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}>
                        {item.title}
                      </span>
                    </div>
                    <span style={{ color: '#71717A', fontSize: 11, flexShrink: 0 }}>
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <div style={{
                    color: unread ? '#D4D4D8' : '#71717A',
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}>
                    {item.message}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      open={open}
      onOpenChange={handleOpenChange}
      placement="bottomRight"
      overlayInnerStyle={{
        background: '#121216',
        border: '1px solid #27272A',
        borderRadius: 12,
        padding: 14,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
      }}
      arrow={false}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer', padding: 4 }}>
        <Badge count={unreadCount} overflowCount={99} size="small">
          <BellOutlined style={{ fontSize: 18, color: '#A1A1AA' }} />
        </Badge>
      </span>
    </Popover>
  );
};

export default NotificationBell;
