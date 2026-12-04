package com.phova.licenseload.board;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.board.BoardDtos.BoardView;
import com.phova.licenseload.board.BoardDtos.EventView;
import com.phova.licenseload.board.BoardDtos.WorkRequest;
import com.phova.licenseload.security.AuthUser;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/board")
public class BoardController {
    private final BoardService board;
    private final Clock clock;

    public BoardController(BoardService board, Clock clock) {
        this.board = board;
        this.clock = clock;
    }

    @GetMapping
    public BoardView get() {
        return board.board();
    }

    @PostMapping("/licenses/{licenseId}/take")
    public BoardView take(@PathVariable long licenseId, @Valid @RequestBody WorkRequest body) {
        return board.take(licenseId, body, AuthUser.current());
    }

    @PostMapping("/licenses/{licenseId}/wait")
    public BoardView joinLine(@PathVariable long licenseId, @Valid @RequestBody WorkRequest body) {
        return board.joinLine(licenseId, body, AuthUser.current());
    }

    @PostMapping("/licenses/{licenseId}/watch")
    public BoardView watch(@PathVariable long licenseId) {
        return board.watch(licenseId, AuthUser.current());
    }

    @DeleteMapping("/licenses/{licenseId}/watch")
    public BoardView unwatch(@PathVariable long licenseId) {
        return board.unwatch(licenseId, AuthUser.current());
    }

    @PostMapping("/sessions/{id}/release")
    public BoardView release(@PathVariable long id) {
        return board.release(id, AuthUser.current());
    }

    @PostMapping("/sessions/{id}/keep")
    public BoardView keep(@PathVariable long id) {
        return board.keep(id, AuthUser.current());
    }

    @PostMapping("/waits/{id}/leave")
    public BoardView leave(@PathVariable long id) {
        return board.leaveLine(id, AuthUser.current());
    }

    /** Activity log. Dates are whole days in UTC; "to" is included. Defaults to the last 30 days. */
    @GetMapping("/events")
    public List<EventView> events(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                  @RequestParam(defaultValue = "200") int limit) {
        Instant end = to == null ? clock.instant().plus(Duration.ofMinutes(1)) : to.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant start = from == null ? end.minus(Duration.ofDays(30)) : from.atStartOfDay().toInstant(ZoneOffset.UTC);
        return board.events(start, end, limit);
    }
}
