package com.phova.licenseload.license;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.board.BoardService;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.license.LicenseDtos.CreateLicense;
import com.phova.licenseload.license.LicenseDtos.LicenseView;
import com.phova.licenseload.license.LicenseDtos.UpdateLicense;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/licenses")
public class LicenseController {
    private final LicenseRepository licenses;
    private final BoardService board;

    public LicenseController(LicenseRepository licenses, BoardService board) {
        this.licenses = licenses;
        this.board = board;
    }

    @GetMapping
    public List<LicenseView> list() {
        return licenses.findAllByOrderByCodeAsc().stream().map(LicenseView::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    @Transactional
    public LicenseView create(@Valid @RequestBody CreateLicense body) {
        if (licenses.findByCode(body.code().trim()).isPresent()) {
            throw ApiException.conflict("A license with code " + body.code() + " already exists.");
        }
        var lic = new License(body.code().trim(), body.name().trim(), false);
        lic.setSeats(body.seats());
        if (body.calendar() != null) lic.setCalendar(body.calendar());
        return LicenseView.of(licenses.save(lic));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    @Transactional
    public LicenseView update(@PathVariable long id, @Valid @RequestBody UpdateLicense body) {
        var lic = licenses.findById(id).orElseThrow(() -> ApiException.notFound("License"));
        if (body.name() != null && !body.name().isBlank()) lic.setName(body.name().trim());
        if (Boolean.TRUE.equals(body.clearSeats())) lic.setSeats(null);
        else if (body.seats() != null) lic.setSeats(body.seats());
        if (body.calendar() != null) lic.setCalendar(body.calendar());
        if (body.reminderHours() != null) lic.setReminderHours(body.reminderHours());
        if (body.autoReleaseHours() != null) lic.setAutoReleaseHours(body.autoReleaseHours());
        if (Boolean.TRUE.equals(body.clearMaxRunHours())) lic.setMaxRunHours(null);
        else if (body.maxRunHours() != null) lic.setMaxRunHours(body.maxRunHours());
        if (body.active() != null) lic.setActive(body.active());
        if (lic.getAutoReleaseHours() <= lic.getReminderHours()) {
            throw ApiException.badRequest("Automatic release must come after the reminder.");
        }
        // Configured by a person, so no longer an automatically discovered license.
        lic.setDiscovered(false);
        board.fillFreeSeats(lic.getId());
        return LicenseView.of(lic);
    }
}
