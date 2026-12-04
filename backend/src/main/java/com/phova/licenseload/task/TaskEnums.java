package com.phova.licenseload.task;

public final class TaskEnums {
    private TaskEnums() {}

    public enum TaskAction { START, BLOCK, RESUME, DONE, REOPEN }

    public enum TaskStatus { NOT_STARTED, IN_PROGRESS, BLOCKED, DONE }

    public enum BlockReason {
        LICENSE("Waiting for a license"),
        INPUT_DATA("Waiting for input data"),
        REVIEW("Waiting for a review or approval"),
        TEST_RESULTS("Waiting for test results"),
        TECHNICAL("Technical problem"),
        OTHER("Other");

        private final String label;

        BlockReason(String label) { this.label = label; }

        public String label() { return label; }
    }
}
