package com.phova.licenseload.notification;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.notification.NotificationService.Inbox;
import com.phova.licenseload.security.AuthUser;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
    private final NotificationService notifications;

    public NotificationController(NotificationService notifications) {
        this.notifications = notifications;
    }

    /** The 50 latest notifications and the unread count. */
    @GetMapping
    public Inbox inbox() {
        return notifications.inbox(AuthUser.current());
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<Void> read(@PathVariable long id) {
        notifications.markRead(id, AuthUser.current());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    public ResponseEntity<Void> readAll() {
        notifications.markAllRead(AuthUser.current());
        return ResponseEntity.noContent().build();
    }
}
