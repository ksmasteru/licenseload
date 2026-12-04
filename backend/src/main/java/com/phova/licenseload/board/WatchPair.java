package com.phova.licenseload.board;

/** Which user watches which license, without loading the entities. */
public record WatchPair(Long licenseId, Long userId) {}
