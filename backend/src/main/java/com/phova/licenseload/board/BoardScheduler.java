package com.phova.licenseload.board;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Once a minute: sends due "still in use?" reminders, and releases seats whose holder did not answer. */
@Component
public class BoardScheduler {
    private final BoardService board;

    public BoardScheduler(BoardService board) {
        this.board = board;
    }

    @Scheduled(fixedDelayString = "PT1M", initialDelayString = "PT30S")
    public void releaseForgottenSeats() {
        board.sendReminders();
        board.autoRelease();
    }
}
