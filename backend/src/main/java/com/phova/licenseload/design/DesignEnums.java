package com.phova.licenseload.design;

import java.util.List;

public final class DesignEnums {
    private DesignEnums() {}

    public enum Category {
        VALVE, PUMP, OTHER;

        /** From the tracker's ID prefix: V-01 is a valve, P-01 a pump. */
        public static Category fromCode(String code) {
            String c = code == null ? "" : code.trim().toUpperCase();
            if (c.startsWith("V")) return VALVE;
            if (c.startsWith("P")) return PUMP;
            return OTHER;
        }
    }

    /** Design stages in order, then the product stages that follow the design release. */
    public enum Stage {
        CALC("Calculation & Simulation", true),
        D3("3D Design", true),
        D2("2D Design", true),
        REVIEW("Design Review", true),
        MFG("Mfg Folder", true),
        PM("PM Approval", false),
        RFQ("Foundry RFQ", false),
        PROTO("Prototype & Test", false);

        public static final List<Stage> DESIGN = List.of(CALC, D3, D2, REVIEW, MFG);

        private final String label;
        private final boolean design;

        Stage(String label, boolean design) {
            this.label = label;
            this.design = design;
        }

        public String label() { return label; }

        public boolean isDesign() { return design; }
    }

    /** The four groups the team chose for "why did this design stop". */
    public enum ReasonGroup {
        REVIEWS("Reviews & approvals"),
        INPUTS("Inputs & dependencies"),
        PLANNING("Planning & capacity"),
        TOOLS("Tools & rework"),
        OTHER("Other");

        private final String label;

        ReasonGroup(String label) { this.label = label; }

        public String label() { return label; }
    }

    public enum DelayReason {
        DESIGN_REVIEW("Waiting for design review or committee", ReasonGroup.REVIEWS),
        APPROVAL("Waiting for PM approval or sign-off", ReasonGroup.REVIEWS),
        INPUT_DATA("Missing input data or specifications", ReasonGroup.INPUTS),
        OTHER_TEAM("Waiting on another team", ReasonGroup.INPUTS),
        SUPPLIER("Waiting for foundry or supplier", ReasonGroup.INPUTS),
        TEST_RESULTS("Waiting for prototype test results", ReasonGroup.INPUTS),
        OTHER_WORK("Engineer busy on other work", ReasonGroup.PLANNING),
        UNDERESTIMATED("More work than estimated", ReasonGroup.PLANNING),
        ABSENCE("Holiday or absence", ReasonGroup.PLANNING),
        ORGANISATION("Organisation change", ReasonGroup.PLANNING),
        ON_HOLD("Put on hold", ReasonGroup.PLANNING),
        LICENSE("Waiting for a software license", ReasonGroup.TOOLS),
        REWORK("Rework after review", ReasonGroup.TOOLS),
        TECHNICAL("Technical problem", ReasonGroup.TOOLS),
        OTHER("Other", ReasonGroup.OTHER);

        private final String label;
        private final ReasonGroup group;

        DelayReason(String label, ReasonGroup group) {
            this.label = label;
            this.group = group;
        }

        public String label() { return label; }

        public ReasonGroup group() { return group; }
    }

    public enum EventType { IMPORTED, CREATED, PROGRESS, STARTED, RELEASED, REOPENED, BLOCKED, UNBLOCKED, FORECAST, PLAN, NOTE }

    /** Same rules and order as the tracker's DESIGN STATUS column, plus On hold. */
    public enum Health {
        COMPLETED("Completed"),
        ON_HOLD("On hold"),
        NOT_PLANNED("Not planned"),
        UPCOMING("Upcoming"),
        DELAYED("Delayed"),
        AT_RISK("At risk"),
        ON_TRACK("On track");

        private final String label;

        Health(String label) { this.label = label; }

        public String label() { return label; }
    }
}
