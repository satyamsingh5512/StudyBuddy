package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	"studybuddy-backend/internal/config"
	"studybuddy-backend/internal/models"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// ─────────────────────────────────────────────
// Availability CRUD
// ─────────────────────────────────────────────

// GetAvailability returns the authenticated user's availability config.
func GetAvailability(c *fiber.Ctx) error {
	user := c.Locals("user").(models.User)
	col := config.DB.Collection("availabilities")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var avail models.Availability
	err := col.FindOne(ctx, bson.M{"userId": user.ID}).Decode(&avail)
	if err != nil {
		// Return empty structure if none set yet
		return c.JSON(fiber.Map{
			"id":           nil,
			"freeBlocks":   []interface{}{},
			"blockedSlots": []interface{}{},
			"wakeTime":     "",
			"sleepTime":    "",
		})
	}
	return c.JSON(avail)
}

// UpsertAvailability creates or replaces the user's availability config.
func UpsertAvailability(c *fiber.Ctx) error {
	user := c.Locals("user").(models.User)

	var body struct {
		FreeBlocks   []models.TimeBlock `json:"freeBlocks"`
		BlockedSlots []models.TimeBlock `json:"blockedSlots"`
		WakeTime     string             `json:"wakeTime"`
		SleepTime    string             `json:"sleepTime"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	col := config.DB.Collection("availabilities")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	filter := bson.M{"userId": user.ID}
	update := bson.M{
		"$set": bson.M{
			"userId":       user.ID,
			"freeBlocks":   body.FreeBlocks,
			"blockedSlots": body.BlockedSlots,
			"wakeTime":     body.WakeTime,
			"sleepTime":    body.SleepTime,
			"updatedAt":    time.Now(),
		},
		"$setOnInsert": bson.M{
			"_id": primitive.NewObjectID(),
		},
	}
	var result models.Availability
	updateOptions := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	if err := col.FindOneAndUpdate(ctx, filter, update, updateOptions).Decode(&result); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to save availability"})
	}
	return c.JSON(result)
}

// ─────────────────────────────────────────────
// Schedule CRUD
// ─────────────────────────────────────────────

// GetSchedules returns all schedules for the user (optionally filtered by date).
func GetSchedules(c *fiber.Ctx) error {
	user := c.Locals("user").(models.User)
	col := config.DB.Collection("schedules")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	filter := bson.M{"userId": user.ID}
	if date := c.Query("date"); date != "" {
		filter["date"] = date
	}

	opts := options.Find().SetSort(bson.D{{Key: "createdAt", Value: -1}}).SetLimit(30)
	cursor, err := col.Find(ctx, filter, opts)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to fetch schedules"})
	}
	defer cursor.Close(ctx)

	var schedules []models.Schedule
	if err = cursor.All(ctx, &schedules); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to parse schedules"})
	}
	if schedules == nil {
		schedules = []models.Schedule{}
	}
	return c.JSON(schedules)
}

// DeleteSchedule deletes a specific schedule.
func DeleteSchedule(c *fiber.Ctx) error {
	user := c.Locals("user").(models.User)
	id, err := primitive.ObjectIDFromHex(c.Params("id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid schedule ID"})
	}

	col := config.DB.Collection("schedules")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	result, err := col.DeleteOne(ctx, bson.M{"_id": id, "userId": user.ID})
	if err != nil || result.DeletedCount == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Schedule not found"})
	}
	return c.JSON(fiber.Map{"success": true})
}

// UpdateScheduleItem updates a single item inside a schedule (e.g. mark complete).
func UpdateScheduleItem(c *fiber.Ctx) error {
	user := c.Locals("user").(models.User)
	scheduleID, err := primitive.ObjectIDFromHex(c.Params("id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid schedule ID"})
	}
	itemID, err := primitive.ObjectIDFromHex(c.Params("itemId"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid item ID"})
	}

	var body struct {
		Completed *bool   `json:"completed"`
		StartTime *string `json:"startTime"`
		EndTime   *string `json:"endTime"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}
	if body.Completed == nil && body.StartTime == nil && body.EndTime == nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Nothing to update. Send completed and/or startTime+endTime."})
	}

	col := config.DB.Collection("schedules")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	updateFields := bson.M{"updatedAt": time.Now()}
	unsetFields := bson.M{}
	pointsToAdd := 0
	itemFilter := bson.M{"item._id": itemID}
	filter := bson.M{"_id": scheduleID, "userId": user.ID}

	if body.Completed != nil {
		if *body.Completed {
			// Only a false -> true transition awards points. The item predicate
			// makes retries idempotent and prevents unbounded point inflation.
			itemFilter["item.completed"] = bson.M{"$ne": true}
			filter["items"] = bson.M{"$elemMatch": bson.M{"_id": itemID, "completed": bson.M{"$ne": true}}}
			updateFields["items.$[item].completed"] = true
			updateFields["items.$[item].pointsAwarded"] = 15
			pointsToAdd = 15
		} else {
			updateFields["items.$[item].completed"] = false
			unsetFields["items.$[item].pointsAwarded"] = ""
		}
	}

	// Optional reschedule: validate HH:MM clock strings and keep end > start.
	if body.StartTime != nil || body.EndTime != nil {
		if body.StartTime == nil || body.EndTime == nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Both startTime and endTime are required to reschedule"})
		}
		startMin, okStart := parseClockMinutes(*body.StartTime)
		endMin, okEnd := parseClockMinutes(*body.EndTime)
		if !okStart || !okEnd || endMin <= startMin {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid time range. Use HH:MM with end after start."})
		}
		if startMin < 0 || endMin > 24*60 {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Time range must be within a single day"})
		}
		updateFields["items.$[item].startTime"] = formatClockMinutes(startMin)
		updateFields["items.$[item].endTime"] = formatClockMinutes(endMin)
		// A reschedule should match the item regardless of completion state.
		if body.Completed == nil {
			filter["items._id"] = itemID
		}
	}

	update := bson.M{"$set": updateFields}
	if len(unsetFields) > 0 {
		update["$unset"] = unsetFields
	}
	arrayFilters := options.Update().SetArrayFilters(options.ArrayFilters{Filters: []interface{}{itemFilter}})
	result, err := col.UpdateOne(ctx, filter, update, arrayFilters)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to update item"})
	}

	if result.MatchedCount == 0 {
		// A repeated completion is a successful idempotent no-op; missing or
		// unowned schedule items remain a real not-found error.
		if body.Completed != nil && *body.Completed {
			var existing struct {
				ID primitive.ObjectID `bson:"_id"`
			}
			lookupErr := col.FindOne(ctx, bson.M{"_id": scheduleID, "userId": user.ID, "items._id": itemID}, options.FindOne().SetProjection(bson.M{"_id": 1})).Decode(&existing)
			if lookupErr == nil {
				return c.JSON(fiber.Map{"success": true, "pointsAwarded": 0})
			}
		}
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Schedule item not found"})
	}

	if pointsToAdd > 0 {
		usersCol := config.DB.Collection("users")
		if _, err := usersCol.UpdateOne(ctx, bson.M{"_id": user.ID}, bson.M{"$inc": bson.M{"totalPoints": pointsToAdd}}); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to award points"})
		}
	}

	return c.JSON(fiber.Map{"success": true, "pointsAwarded": pointsToAdd})
}

// ─────────────────────────────────────────────
// Clock helpers
// ─────────────────────────────────────────────

// scheduleLocation resolves an IANA timezone name sent by the client. The
// server clock is used when the name is missing or unknown, so generation never
// fails because of a bad timezone string.
func scheduleLocation(name string) *time.Location {
	name = strings.TrimSpace(name)
	if name == "" {
		return time.Now().Location()
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return time.Now().Location()
	}
	return loc
}

// parseClockMinutes accepts the formats models tend to emit ("9:00", "09:00",
// "9 PM", "09:30 pm", "21:00") and returns minutes past midnight.
func parseClockMinutes(value string) (int, bool) {
	raw := strings.ToUpper(strings.TrimSpace(value))
	if raw == "" {
		return 0, false
	}

	suffix := ""
	for _, marker := range []string{"AM", "PM"} {
		if strings.HasSuffix(raw, marker) {
			suffix = marker
			raw = strings.TrimSpace(strings.TrimSuffix(raw, marker))
			break
		}
	}

	var hour, minute int
	switch parts := strings.Split(raw, ":"); len(parts) {
	case 1:
		if _, err := fmt.Sscanf(parts[0], "%d", &hour); err != nil {
			return 0, false
		}
	case 2, 3:
		if _, err := fmt.Sscanf(parts[0], "%d", &hour); err != nil {
			return 0, false
		}
		if _, err := fmt.Sscanf(parts[1], "%d", &minute); err != nil {
			return 0, false
		}
	default:
		return 0, false
	}

	switch suffix {
	case "AM":
		if hour == 12 {
			hour = 0
		}
	case "PM":
		if hour != 12 {
			hour += 12
		}
	}

	if hour < 0 || hour > 24 || minute < 0 || minute > 59 {
		return 0, false
	}
	total := hour*60 + minute
	if total > 24*60 {
		return 0, false
	}
	return total, true
}

func formatClockMinutes(total int) string {
	if total >= 24*60 {
		total = 24*60 - 1
	}
	if total < 0 {
		total = 0
	}
	return fmt.Sprintf("%02d:%02d", total/60, total%60)
}

// ceilToQuarterHour rounds forward to the next quarter hour so a plan generated
// at 13:41 starts at a clean 13:45 rather than mid-minute.
func ceilToQuarterHour(total int) int {
	if remainder := total % 15; remainder != 0 {
		total += 15 - remainder
	}
	return total
}

// normalizeScheduleItems rewrites times into strict "HH:MM", drops blocks that
// already finished, trims a block that straddles earliestMin, and returns the
// remaining items ordered by start time. earliestMin < 0 disables the cutoff.
func normalizeScheduleItems(items []models.ScheduleItem, earliestMin int) []models.ScheduleItem {
	kept := make([]models.ScheduleItem, 0, len(items))

	for _, item := range items {
		start, okStart := parseClockMinutes(item.StartTime)
		end, okEnd := parseClockMinutes(item.EndTime)
		if !okStart || !okEnd || end <= start {
			continue
		}

		if earliestMin >= 0 {
			if end <= earliestMin {
				// Entirely in the past.
				continue
			}
			if start < earliestMin {
				start = earliestMin
			}
			if end <= start {
				continue
			}
		}

		item.StartTime = formatClockMinutes(start)
		item.EndTime = formatClockMinutes(end)
		kept = append(kept, item)
	}

	sort.SliceStable(kept, func(i, j int) bool {
		left, _ := parseClockMinutes(kept[i].StartTime)
		right, _ := parseClockMinutes(kept[j].StartTime)
		return left < right
	})

	return kept
}

// ─────────────────────────────────────────────
// Gemini AI Schedule Generation
// ─────────────────────────────────────────────

// GenerateSchedule calls the AI to create a structured time-blocked study plan.
func GenerateSchedule(c *fiber.Ctx) error {
	user := c.Locals("user").(models.User)

	var body struct {
		Prompt   string `json:"prompt"`
		Date     string `json:"date"`     // "2026-07-10"
		Timezone string `json:"timezone"` // IANA name, e.g. "Asia/Kolkata"
	}
	if err := c.BodyParser(&body); err != nil || body.Prompt == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Prompt is required"})
	}

	loc := scheduleLocation(body.Timezone)
	now := time.Now().In(loc)
	if body.Date == "" {
		body.Date = now.Format("2006-01-02")
	}

	// When planning the current day, the plan must begin at the upcoming
	// quarter hour. Past-dated requests keep the full day available.
	earliestMin := -1
	timingRule := "This date is not today, so plan the full available day."
	if body.Date == now.Format("2006-01-02") {
		earliestMin = ceilToQuarterHour(now.Hour()*60 + now.Minute())
		if earliestMin >= 24*60-30 {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"error": "Too little time left today. Generate a schedule for tomorrow instead.",
			})
		}
		timingRule = fmt.Sprintf(
			"The current local time is %s. This schedule is for TODAY, so no block may be placed before %s. Plan only the remaining hours of the day.",
			now.Format("15:04"), formatClockMinutes(earliestMin),
		)
	}

	// Fetch availability context
	availCol := config.DB.Collection("availabilities")
	// Availability is a small read; keep its timeout independent from the
	// slower external AI call so a successful generation can still be saved.
	availabilityCtx, availabilityCancel := context.WithTimeout(context.Background(), 5*time.Second)
	var avail models.Availability
	_ = availCol.FindOne(availabilityCtx, bson.M{"userId": user.ID}).Decode(&avail)
	availabilityCancel()

	weekday := int(now.Weekday())
	if planned, err := time.ParseInLocation("2006-01-02", body.Date, loc); err == nil {
		weekday = int(planned.Weekday())
	}
	availContext := buildAvailabilityContext(avail, weekday)

	// Refuse before calling the model when the prompt would be unsatisfiable
	// (e.g. it is 22:15 and the day ends at 22:00). Models answer that with an
	// empty array, which surfaced as a confusing "AI returned empty schedule".
	usable := plannableWindows(availabilityForDay(avail, weekday), earliestMin)
	if totalMinutes(usable) < minimumPlannableMinutes {
		return c.Status(fiber.StatusUnprocessableEntity).JSON(fiber.Map{
			"error": "There is no free time left in your availability for that day. Generate a schedule for tomorrow, or widen your available hours.",
		})
	}
	// Small models handle one explicit list far better than wake/sleep, free
	// windows, busy slots and a start-time rule they must intersect themselves.
	// When those disagreed, every block landed outside the free time and the
	// availability filter below dropped them all.
	usableRule := fmt.Sprintf(
		"Place every block ENTIRELY inside these usable windows (already adjusted for the current time and busy slots): %s. Never place anything outside them. The first block starts at %s.",
		describeWindows(usable), formatClockMinutes(usable[0].start),
	)
	blockRule := "6-10 blocks"
	if totalMinutes(usable) < 180 {
		blockRule = "as many blocks as fit (fewer is fine for short windows)"
	}

	// Build the AI prompt — concise and strict to work with smaller free models
	systemPrompt := fmt.Sprintf(`You are a study schedule planner. Output ONLY a raw JSON array, nothing else.

User: %s | Goal: %s | Date: %s
Availability: %s
Timing: %s
Usable windows: %s

Request: %s

Return a JSON array where each object has EXACTLY these fields:
[{"taskTitle":"...","subject":"...","description":"...","startTime":"HH:MM","endTime":"HH:MM","date":"%s","priority":"low|medium|high"}]

Rules: %s, no overlaps, include breaks, 24-hour zero-padded time format, specific task titles, every block inside the usable windows. Output ONLY the JSON array.`,
		user.Name, user.ExamGoal, body.Date,
		availContext,
		timingRule,
		usableRule,
		body.Prompt,
		body.Date,
		blockRule,
	)

	// Bound the external generation separately from MongoDB writes. Provider
	// retries must not consume the context needed to persist a valid result.
	aiCtx, aiCancel := context.WithTimeout(context.Background(), 90*time.Second)
	requestID, _ := c.Locals("requestid").(string)
	scheduleItems, err := callGemini(aiCtx, systemPrompt, requestID)
	aiCancel()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "AI generation failed: " + err.Error()})
	}

	// Enforce the timing constraint rather than trusting the model: normalize the
	// clock format, drop finished blocks, and trim one straddling the cutoff.
	scheduleItems = normalizeScheduleItems(scheduleItems, earliestMin)
	if len(scheduleItems) == 0 {
		return c.Status(fiber.StatusBadGateway).JSON(fiber.Map{
			"error": "The AI only returned time blocks that have already passed. Please try again.",
		})
	}
	// Availability is enforced here too: the model is told about it, but a
	// saved busy slot must never end up with a study block on top of it.
	scheduleItems = fitToAvailability(scheduleItems, availabilityForDay(avail, weekday))
	if len(scheduleItems) == 0 {
		return c.Status(fiber.StatusUnprocessableEntity).JSON(fiber.Map{
			"error": fmt.Sprintf("The AI placed every block outside your free time (%s). Please try again.", describeWindows(usable)),
		})
	}

	// Assign ObjectIDs to each item + normalize fields
	for i := range scheduleItems {
		scheduleItems[i].ID = primitive.NewObjectID()
		scheduleItems[i].Date = body.Date
		// Normalize priority to lowercase so the UI's icon/color map matches
		p := strings.ToLower(strings.TrimSpace(scheduleItems[i].Priority))
		if p != "low" && p != "medium" && p != "high" {
			p = "medium"
		}
		scheduleItems[i].Priority = p
	}

	// Save to DB
	schedule := models.Schedule{
		ID:          primitive.NewObjectID(),
		UserID:      user.ID,
		GeneratedAt: time.Now(),
		Prompt:      body.Prompt,
		Items:       scheduleItems,
		Date:        body.Date,
		CreatedAt:   time.Now(),
		UpdatedAt:   time.Now(),
	}

	col := config.DB.Collection("schedules")
	writeCtx, writeCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer writeCancel()
	if _, err := col.InsertOne(writeCtx, schedule); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to save schedule"})
	}

	// ── Mirror schedule tasks into the todos collection so they appear on the
	//    Dashboard task list. Skip "Break" items. Replace any previously
	//    schedule-generated todos for this same date to avoid duplicates on
	//    regeneration. ──
	syncScheduleToTodos(writeCtx, user.ID, body.Date, scheduleItems, loc)
	notifyTodoChanged(user.ID)

	return c.JSON(schedule)
}

// priorityToDifficulty maps schedule priority → todo difficulty.
func priorityToDifficulty(priority string) string {
	switch strings.ToLower(priority) {
	case "high":
		return "hard"
	case "low":
		return "easy"
	default:
		return "medium"
	}
}

// syncScheduleToTodos creates Dashboard todos from schedule items for a date,
// clearing any prior schedule-generated todos for that date first.
func syncScheduleToTodos(ctx context.Context, userID primitive.ObjectID, date string, items []models.ScheduleItem, loc *time.Location) {
	todosCol := config.DB.Collection("todos")

	// Parse the schedule date in the user's calendar timezone. Storing local
	// midnight as UTC shifts plans to the previous day for negative offsets.
	parsedDate, err := time.ParseInLocation("2006-01-02", date, loc)
	if err != nil {
		parsedDate = time.Now().In(loc)
	}
	dayStart := time.Date(parsedDate.Year(), parsedDate.Month(), parsedDate.Day(), 0, 0, 0, 0, loc)
	dayEnd := dayStart.AddDate(0, 0, 1)

	// Remove previously schedule-generated todos for this date (avoid dupes on re-gen)
	_, _ = todosCol.DeleteMany(ctx, bson.M{
		"userId": userID,
		"source": "schedule",
		"scheduledDate": bson.M{
			"$gte": dayStart,
			"$lt":  dayEnd,
		},
	})

	// Build fresh todos (skip breaks)
	docs := make([]interface{}, 0, len(items))
	for _, it := range items {
		if strings.EqualFold(strings.TrimSpace(it.Subject), "break") {
			continue
		}
		sd := dayStart
		todo := models.Todo{
			ID:              primitive.NewObjectID(),
			UserID:          userID,
			Title:           it.TaskTitle,
			Subject:         it.Subject,
			Difficulty:      priorityToDifficulty(it.Priority),
			QuestionsTarget: 0,
			Completed:       it.Completed,
			ScheduledDate:   &sd,
			DueDate:         &sd,
			Source:          "schedule",
			StartTime:       it.StartTime,
			EndTime:         it.EndTime,
			CreatedAt:       time.Now(),
			UpdatedAt:       time.Now(),
		}
		if todo.Subject == "" {
			todo.Subject = "Study"
		}
		docs = append(docs, todo)
	}

	if len(docs) > 0 {
		_, _ = todosCol.InsertMany(ctx, docs)
	}
}

// dayWindow is one clock interval in minutes from local midnight.
type dayWindow struct {
	start, end int
	label      string
}

// dayAvailability is the part of the weekly blueprint that applies to one date.
type dayAvailability struct {
	configured bool
	wake       int // minutes; the planning day starts here
	sleep      int // minutes; the planning day ends here
	free       []dayWindow
	busy       []dayWindow
}

// availabilityForDay extracts the wake/sleep bounds, free windows and busy
// slots for weekday (0=Sunday). A config with only busy slots still counts as
// configured: those are exactly the hours the planner must avoid.
func availabilityForDay(avail models.Availability, weekday int) dayAvailability {
	day := dayAvailability{wake: 8 * 60, sleep: 22 * 60}
	if wake, ok := parseClockMinutes(avail.WakeTime); ok {
		day.wake = wake
		day.configured = true
	}
	if sleep, ok := parseClockMinutes(avail.SleepTime); ok {
		day.sleep = sleep
		day.configured = true
	}
	// A sleep time at or before waking (e.g. 01:00) means after midnight; the
	// plan for this date simply runs to the end of the day.
	if day.sleep <= day.wake {
		day.sleep = 24 * 60
	}
	collect := func(blocks []models.TimeBlock) []dayWindow {
		out := []dayWindow{}
		for _, b := range blocks {
			if b.DayOfWeek != weekday {
				continue
			}
			start, okStart := parseClockMinutes(b.StartTime)
			end, okEnd := parseClockMinutes(b.EndTime)
			if !okStart || !okEnd || end <= start {
				continue
			}
			out = append(out, dayWindow{start: start, end: end, label: strings.TrimSpace(b.Label)})
		}
		sort.Slice(out, func(i, j int) bool { return out[i].start < out[j].start })
		return out
	}
	day.free = collect(avail.FreeBlocks)
	day.busy = collect(avail.BlockedSlots)
	if len(avail.FreeBlocks) > 0 || len(avail.BlockedSlots) > 0 {
		day.configured = true
	}
	return day
}

// buildAvailabilityContext describes, for the prompt, only the date being
// planned. Sending the whole week made the model mix up days, so a busy slot
// on Monday could be ignored on a Monday plan while Tuesday's hours were used.
func buildAvailabilityContext(avail models.Availability, weekday int) string {
	day := availabilityForDay(avail, weekday)
	if !day.configured {
		return "No availability configured. Plan between 08:00 and 22:00."
	}
	days := []string{"Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"}
	name := "this day"
	if weekday >= 0 && weekday <= 6 {
		name = days[weekday]
	}
	var b strings.Builder
	fmt.Fprintf(&b, "The date is a %s. Schedule only between %s and %s.", name, formatClockMinutes(day.wake), formatClockMinutes(day.sleep))
	if len(day.free) > 0 {
		b.WriteString(" Study blocks must fall inside these free windows only: ")
		for i, w := range day.free {
			if i > 0 {
				b.WriteString(", ")
			}
			fmt.Fprintf(&b, "%s-%s", formatClockMinutes(w.start), formatClockMinutes(w.end))
		}
		b.WriteString(".")
	}
	if len(day.busy) > 0 {
		b.WriteString(" The user is busy at these times, so place nothing there: ")
		for i, w := range day.busy {
			if i > 0 {
				b.WriteString(", ")
			}
			label := w.label
			if label == "" {
				label = "busy"
			}
			fmt.Fprintf(&b, "%s-%s (%s)", formatClockMinutes(w.start), formatClockMinutes(w.end), label)
		}
		b.WriteString(".")
	}
	return b.String()
}

// minimumBlockMinutes drops slivers left behind after trimming.
const minimumBlockMinutes = 10

// minimumPlannableMinutes is the least free time worth asking the model to fill.
const minimumPlannableMinutes = 30

// plannableWindows returns the intervals the planner may still use: the free
// windows (or wake..sleep when none are set) from earliest onward, with busy
// slots cut out. earliest < 0 means the whole day is available. Unconfigured
// days use the same 08:00-22:00 bounds the prompt states.
func plannableWindows(day dayAvailability, earliest int) []dayWindow {
	lower := max(day.wake, earliest)
	base := day.free
	if len(base) == 0 {
		base = []dayWindow{{start: day.wake, end: day.sleep}}
	}
	out := []dayWindow{}
	for _, w := range base {
		pieces := []dayWindow{{start: max(w.start, lower), end: min(w.end, day.sleep)}}
		for _, busy := range day.busy {
			next := []dayWindow{}
			for _, p := range pieces {
				if busy.end <= p.start || busy.start >= p.end {
					next = append(next, p)
					continue
				}
				if busy.start > p.start {
					next = append(next, dayWindow{start: p.start, end: busy.start})
				}
				if busy.end < p.end {
					next = append(next, dayWindow{start: busy.end, end: p.end})
				}
			}
			pieces = next
		}
		for _, p := range pieces {
			if p.end-p.start >= minimumBlockMinutes {
				out = append(out, p)
			}
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].start < out[j].start })
	return out
}

// totalMinutes sums the length of windows.
func totalMinutes(windows []dayWindow) int {
	total := 0
	for _, w := range windows {
		total += w.end - w.start
	}
	return total
}

// describeWindows renders windows as "HH:MM-HH:MM, HH:MM-HH:MM".
func describeWindows(windows []dayWindow) string {
	parts := make([]string, 0, len(windows))
	for _, w := range windows {
		parts = append(parts, formatClockMinutes(w.start)+"-"+formatClockMinutes(w.end))
	}
	return strings.Join(parts, ", ")
}

// fitToAvailability enforces the user's availability on what the model
// returned, instead of trusting it to follow the prompt. Each block is
// clipped to wake/sleep, to the free window it overlaps most (when the day
// has free windows), and cut around busy slots, keeping the longest piece.
// Items must already be normalised to "HH:MM" by normalizeScheduleItems.
func fitToAvailability(items []models.ScheduleItem, day dayAvailability) []models.ScheduleItem {
	if !day.configured {
		return items
	}
	kept := make([]models.ScheduleItem, 0, len(items))
	for _, item := range items {
		start, okStart := parseClockMinutes(item.StartTime)
		end, okEnd := parseClockMinutes(item.EndTime)
		if !okStart || !okEnd {
			continue
		}
		if start < day.wake {
			start = day.wake
		}
		if end > day.sleep {
			end = day.sleep
		}
		if len(day.free) > 0 {
			best, bestOverlap := dayWindow{}, 0
			for _, w := range day.free {
				overlap := min(end, w.end) - max(start, w.start)
				if overlap > bestOverlap {
					best, bestOverlap = w, overlap
				}
			}
			if bestOverlap <= 0 {
				continue
			}
			start, end = max(start, best.start), min(end, best.end)
		}
		for _, busy := range day.busy {
			if busy.end <= start || busy.start >= end {
				continue
			}
			before := busy.start - start
			after := end - busy.end
			if before >= after {
				end = busy.start
			} else {
				start = busy.end
			}
		}
		if end-start < minimumBlockMinutes {
			continue
		}
		item.StartTime = formatClockMinutes(start)
		item.EndTime = formatClockMinutes(end)
		kept = append(kept, item)
	}
	return kept
}

// callGemini generates schedule items using whatever AI provider is configured.
// Tries Groq first (fast, reliable, generous free tier), then falls back to
// OpenRouter. Works as long as EITHER key is present.
func callGemini(ctx context.Context, prompt, requestID string) ([]models.ScheduleItem, error) {
	groqKey := os.Getenv("GROQ_API_KEY")
	orKey := os.Getenv("OPENROUTER_API_KEY")

	if orKey == "" && groqKey == "" {
		return nil, fmt.Errorf("no AI key configured — set GROQ_API_KEY or OPENROUTER_API_KEY")
	}

	var lastErr error

	// ── Try Groq first (most reliable) ──
	if groqKey != "" {
		model := os.Getenv("GROQ_SCHEDULE_MODEL")
		if model == "" {
			model = "openai/gpt-oss-120b"
		}
		items, err := callScheduleAI(
			ctx, requestID, "groq", "https://api.groq.com/openai/v1/chat/completions",
			groqKey, model, prompt, false,
		)
		if err == nil {
			return items, nil
		}
		lastErr = fmt.Errorf("Groq: %w", err)
	}

	// ── Fall back to OpenRouter ──
	if orKey != "" {
		model := os.Getenv("OPENROUTER_MODEL")
		if model == "" {
			model = "google/gemma-4-26b-a4b-it:free"
		}
		// Gemma needs system merged into user; other models can use system role.
		mergeSystem := strings.Contains(strings.ToLower(model), "gemma")
		items, err := callScheduleAI(
			ctx, requestID, "openrouter", "https://openrouter.ai/api/v1/chat/completions",
			orKey, model, prompt, mergeSystem,
		)
		if err == nil {
			return items, nil
		}
		if lastErr != nil {
			lastErr = fmt.Errorf("%v; OpenRouter: %w", lastErr, err)
		} else {
			lastErr = fmt.Errorf("OpenRouter: %w", err)
		}
	}

	return nil, lastErr
}

// callScheduleAI calls any OpenAI-compatible chat endpoint and parses schedule items.
// Retries up to 3 times on 429. `mergeSystem` merges instructions into the user
// message (required for Gemma which rejects the system role).
func callScheduleAI(ctx context.Context, requestID, provider, endpoint, apiKey, model, userPrompt string, mergeSystem bool) ([]models.ScheduleItem, error) {
	const maxAttempts = 3
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		items, retryAfter, err := doScheduleRequest(ctx, requestID, provider, endpoint, apiKey, model, userPrompt, mergeSystem, attempt)
		if err == nil {
			return items, nil
		}
		if retryAfter > 0 && attempt < maxAttempts {
			timer := time.NewTimer(retryAfter)
			select {
			case <-ctx.Done():
				if !timer.Stop() {
					<-timer.C
				}
				return nil, ctx.Err()
			case <-timer.C:
			}
			continue
		}
		if attempt == maxAttempts && retryAfter > 0 {
			return nil, fmt.Errorf("rate limited after %d attempts", maxAttempts)
		}
		return nil, err
	}
	return nil, fmt.Errorf("unexpected end of retry loop")
}

// doScheduleRequest makes a single OpenAI-compatible chat completion call.
// Returns (items, retryAfter, error). retryAfter > 0 means it was a 429.
// Reuse one transport so repeated schedule attempts keep connections warm and
// do not allocate a new HTTP client for every request.
var scheduleHTTPClient = &http.Client{Timeout: 45 * time.Second}

func doScheduleRequest(ctx context.Context, requestID, provider, endpoint, apiKey, model, userPrompt string, mergeSystem bool, attempt int) ([]models.ScheduleItem, time.Duration, error) {
	instruction := "You ONLY output a raw JSON array. No markdown, no code fences, no explanation before or after. Start your response with [ and end with ]."

	var messages []map[string]string
	if mergeSystem {
		// Gemma-safe: everything in one user message (Gemma rejects system role)
		messages = []map[string]string{
			{"role": "user", "content": instruction + "\n\n" + userPrompt},
		}
	} else {
		// Groq/Llama: proper system + user split
		messages = []map[string]string{
			{"role": "system", "content": instruction},
			{"role": "user", "content": userPrompt},
		}
	}

	reqBody := map[string]interface{}{
		"model":       model,
		"messages":    messages,
		"temperature": 0.3,
		"max_tokens":  4096,
	}

	bodyBytes, err := json.Marshal(reqBody)
	if err != nil {
		return nil, 0, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, 0, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)
	httpReq.Header.Set("HTTP-Referer", "https://sbd.satym.in")
	httpReq.Header.Set("X-Title", "StudyBuddy")

	startedAt := time.Now()
	resp, err := scheduleHTTPClient.Do(httpReq)
	latencyMs := time.Since(startedAt).Milliseconds()
	if err != nil {
		log.Printf("ai_call request_id=%s provider=%s model=%s attempt=%d status=0 latency_ms=%d network_error=true", requestID, provider, model, attempt, latencyMs)
		return nil, 0, fmt.Errorf("network error: %w", err)
	}
	defer resp.Body.Close()
	log.Printf("ai_call request_id=%s provider=%s model=%s attempt=%d status=%d latency_ms=%d", requestID, provider, model, attempt, resp.StatusCode, latencyMs)

	b, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, 0, err
	}

	if resp.StatusCode == http.StatusTooManyRequests {
		retryDelay := 15 * time.Second
		if ra := resp.Header.Get("Retry-After"); ra != "" {
			var secs float64
			if _, scanErr := fmt.Sscanf(ra, "%f", &secs); scanErr == nil && secs > 0 {
				retryDelay = time.Duration((secs + 1) * float64(time.Second))
			}
		}
		return nil, retryDelay, fmt.Errorf("rate limited (429)")
	}

	if resp.StatusCode != http.StatusOK {
		return nil, 0, fmt.Errorf("API error %d: %s", resp.StatusCode, string(b[:safeMin(300, len(b))]))
	}

	var result struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(b, &result); err != nil {
		return nil, 0, fmt.Errorf("bad response: %w — raw: %s", err, string(b[:safeMin(300, len(b))]))
	}
	if result.Error != nil {
		return nil, 0, fmt.Errorf("%s", result.Error.Message)
	}
	if len(result.Choices) == 0 || result.Choices[0].Message.Content == "" {
		return nil, 0, fmt.Errorf("empty response — raw: %s", string(b[:safeMin(300, len(b))]))
	}

	rawText := extractJSONArray(strings.TrimSpace(result.Choices[0].Message.Content))

	var items []models.ScheduleItem
	if err := json.Unmarshal([]byte(rawText), &items); err != nil {
		return nil, 0, fmt.Errorf("could not parse schedule JSON: %w — got: %s", err, rawText[:safeMin(400, len(rawText))])
	}
	if len(items) == 0 {
		content := result.Choices[0].Message.Content
		log.Printf("ai_empty_schedule request_id=%s provider=%s model=%s content=%q", requestID, provider, model, content[:safeMin(500, len(content))])
		return nil, 0, fmt.Errorf("AI returned empty schedule")
	}

	return items, 0, nil
}

// extractJSONArray robustly pulls the first complete JSON array out of a
// string that may contain markdown fences, preamble text, or extra prose.
func extractJSONArray(s string) string {
	// Strip common markdown fences first
	s = strings.TrimSpace(s)
	for _, fence := range []string{"```json", "```JSON", "```"} {
		if idx := strings.Index(s, fence); idx != -1 {
			s = s[idx+len(fence):]
			if end := strings.Index(s, "```"); end != -1 {
				s = s[:end]
			}
			s = strings.TrimSpace(s)
			break
		}
	}

	// Find the outermost [ ... ] with proper bracket balancing
	start := strings.Index(s, "[")
	if start == -1 {
		return s
	}
	depth := 0
	inString := false
	escaped := false
	for i := start; i < len(s); i++ {
		ch := s[i]
		if escaped {
			escaped = false
			continue
		}
		if ch == '\\' && inString {
			escaped = true
			continue
		}
		if ch == '"' {
			inString = !inString
			continue
		}
		if inString {
			continue
		}
		if ch == '[' {
			depth++
		} else if ch == ']' {
			depth--
			if depth == 0 {
				return s[start : i+1]
			}
		}
	}
	// Fallback: return from [ to last ]
	if end := strings.LastIndex(s, "]"); end > start {
		return s[start : end+1]
	}
	return s[start:]
}

func safeMin(a, b int) int {
	if a < b {
		return a
	}
	return b
}
