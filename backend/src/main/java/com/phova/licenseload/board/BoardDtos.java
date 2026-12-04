package com.phova.licenseload.board;

import java.time.Instant;
import java.util.List;

import com.phova.licenseload.board.BoardEnums.EventType;
import com.phova.licenseload.license.LicenseDtos.LicenseRef;
import com.phova.licenseload.license.LicenseDtos.LicenseView;
import com.phova.licenseload.user.UserDtos.UserRef;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class BoardDtos {
    private BoardDtos() {}

    public record WorkRequest(@NotBlank @Size(max = 120) String pump, @NotBlank @Size(max = 80) String stage) {}

    public record SessionView(long id, UserRef user, String pump, String stage, Instant startedAt, Instant confirmedAt,
                              Instant reminderAt, Instant autoReleaseAt, Instant runLimitAt) {}

    public record WaitView(long id, UserRef user, String pump, String stage, Instant since) {}

    /** watcherIds: people who asked to be told when this license is free. */
    public record LicenseBoard(LicenseView license, int seats, int free, List<SessionView> sessions, List<WaitView> queue,
                               List<Long> watcherIds) {}

    public record BoardView(Instant serverTime, List<LicenseBoard> licenses) {}

    public record EventView(long id, Instant at, EventType type, UserRef user, LicenseRef license, String pump, String stage,
                            Long durationSeconds, UserRef actor) {}
}
