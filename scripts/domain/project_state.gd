class_name ProjectState
extends RefCounted

var id := ""
var template_id := ""
var project_name := ""
var category := "web"
var reward := 0
var upfront_payment := 0
var required_work := 100.0
var progress := 0.0
var deadline_weeks := 8
var remaining_weeks := 8
var required_skills := {"web": 0, "mobile": 0, "infrastructure": 0}
var recommended_people := 1
var spec_stability := 70
var client_quality := 70
var quality_requirement := 50
var quality := 50.0
var technical_debt := 0.0
var client_satisfaction := 50.0
var reputation_reward := 4
var penalty := 0
var policy := GameConstants.POLICY_BALANCED
var overtime := GameConstants.OVERTIME_NONE
var status := GameConstants.STATUS_OFFERED
var assigned_employee_ids: Array[String] = []

func _init(values: Dictionary = {}) -> void:
	for key in values:
		if key == "name":
			project_name = str(values[key])
		elif key == "assigned_employee_ids":
			assigned_employee_ids.assign(Array(values[key], TYPE_STRING, "", null))
		elif key == "required_skills":
			required_skills = values[key].duplicate(true)
		elif key in ["id", "template_id", "category", "reward", "upfront_payment", "required_work", "progress", "deadline_weeks", "remaining_weeks", "recommended_people", "spec_stability", "client_quality", "quality_requirement", "quality", "technical_debt", "client_satisfaction", "reputation_reward", "penalty", "policy", "overtime", "status"]:
			set(key, values[key])

func progress_percent() -> int:
	if required_work <= 0:
		return 100
	return roundi(clampf(progress / required_work * 100.0, 0.0, 100.0))

func is_active() -> bool:
	return status in [GameConstants.STATUS_ACCEPTED, GameConstants.STATUS_DEVELOPMENT, GameConstants.STATUS_AT_RISK]

func to_dict() -> Dictionary:
	return {
		"id": id, "template_id": template_id, "name": project_name, "category": category,
		"reward": reward, "upfront_payment": upfront_payment, "required_work": required_work,
		"progress": progress, "deadline_weeks": deadline_weeks, "remaining_weeks": remaining_weeks,
		"required_skills": required_skills, "recommended_people": recommended_people,
		"spec_stability": spec_stability, "client_quality": client_quality,
		"quality_requirement": quality_requirement, "quality": quality,
		"technical_debt": technical_debt, "client_satisfaction": client_satisfaction,
		"reputation_reward": reputation_reward, "penalty": penalty, "policy": policy,
		"overtime": overtime, "status": status, "assigned_employee_ids": assigned_employee_ids
	}

static func from_dict(values: Dictionary) -> ProjectState:
	return ProjectState.new(values)
