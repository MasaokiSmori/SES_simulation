class_name EmployeeState
extends RefCounted

var id := ""
var employee_name := ""
var role := GameConstants.ROLE_ENGINEER
var level := 1
var salary := 300_000
var fatigue := 0
var satisfaction := 70
var experience := 0
var skills := {"web": 0, "mobile": 0, "infrastructure": 0}
var traits: Array[String] = []
var assigned_project_id := ""
var rest_weeks := 0

func _init(values: Dictionary = {}) -> void:
	for key in values:
		if key == "name":
			employee_name = str(values[key])
		elif key == "traits":
			traits.assign(Array(values[key], TYPE_STRING, "", null))
		elif key == "skills":
			skills = values[key].duplicate(true)
		elif key in ["id", "role", "level", "salary", "fatigue", "satisfaction", "experience", "assigned_project_id", "rest_weeks"]:
			set(key, values[key])

func is_available() -> bool:
	return assigned_project_id.is_empty() and rest_weeks <= 0

func to_dict() -> Dictionary:
	return {
		"id": id, "name": employee_name, "role": role, "level": level,
		"salary": salary, "fatigue": fatigue, "satisfaction": satisfaction,
		"experience": experience, "skills": skills, "traits": traits,
		"assigned_project_id": assigned_project_id, "rest_weeks": rest_weeks
	}

static func from_dict(values: Dictionary) -> EmployeeState:
	return EmployeeState.new(values)
