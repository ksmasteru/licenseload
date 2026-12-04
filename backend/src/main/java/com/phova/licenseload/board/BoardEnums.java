package com.phova.licenseload.board;

public final class BoardEnums {
    private BoardEnums() {}

    public enum EndReason { RELEASED, AUTO_RELEASED, RELEASED_BY_LEAD }

    public enum WaitOutcome { GOT_LICENSE, LEFT, REMOVED }

    /** What happened on the board. Stored as text in board_event.type. */
    public enum EventType { TAKE, RELEASE, AUTO_RELEASE, RELEASE_BY_LEAD, KEEP, WAIT, GOT, LEAVE, REMOVED_FROM_LINE }
}
