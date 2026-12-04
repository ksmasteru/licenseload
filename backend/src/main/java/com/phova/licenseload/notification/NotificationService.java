package com.phova.licenseload.notification;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.AppUser;

@Service
public class NotificationService {
    public record NotificationView(long id, Instant createdAt, String kind, String title, String body, String link, boolean read) {
        static NotificationView of(Notification n) {
            return new NotificationView(n.getId(), n.getCreatedAt(), n.getKind(), n.getTitle(), n.getBody(), n.getLink(), n.getReadAt() != null);
        }
    }

    public record Inbox(long unread, List<NotificationView> items) {}

    private final NotificationRepository notifications;
    private final Clock clock;

    public NotificationService(NotificationRepository notifications, Clock clock) {
        this.notifications = notifications;
        this.clock = clock;
    }

    /** Stores a notification; the person's browser picks it up on its next check (every few seconds). */
    @Transactional
    public void notify(AppUser user, String kind, String title, String body, String link) {
        if (user == null || !user.isActive()) return;
        notifications.save(new Notification(user, clock.instant(), kind, cut(title, 200), cut(body, 500), link));
    }

    @Transactional(readOnly = true)
    public Inbox inbox(AuthUser who) {
        return new Inbox(notifications.countByUser_IdAndReadAtIsNull(who.id()),
                notifications.findTop50ByUser_IdOrderByCreatedAtDescIdDesc(who.id()).stream().map(NotificationView::of).toList());
    }

    @Transactional
    public void markRead(long id, AuthUser who) {
        Notification n = notifications.findById(id).orElseThrow(() -> ApiException.notFound("Notification"));
        if (n.getUser().getId() != who.id()) throw ApiException.notFound("Notification");
        n.markRead(clock.instant());
    }

    @Transactional
    public void markAllRead(AuthUser who) {
        notifications.markAllRead(who.id(), clock.instant());
    }

    private static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
