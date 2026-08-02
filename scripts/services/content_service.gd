class_name ContentService
extends RefCounted

const PROJECTS_PATH := "res://data/projects.json"

static func load_project_templates() -> Array[Dictionary]:
	var file := FileAccess.open(PROJECTS_PATH, FileAccess.READ)
	if file == null:
		push_error("案件データを開けません: %s" % PROJECTS_PATH)
		return []
	var parsed = JSON.parse_string(file.get_as_text())
	if not parsed is Array:
		push_error("案件データの形式が不正です")
		return []
	var templates: Array[Dictionary] = []
	for item in parsed:
		if item is Dictionary and _is_valid_project_template(item):
			templates.append(item)
	return templates

static func _is_valid_project_template(template: Dictionary) -> bool:
	for required_key in ["id", "name", "reward", "upfront_ratio", "required_work", "deadline_weeks", "recommended_people", "required_skills", "quality_requirement", "reputation_reward", "penalty"]:
		if not template.has(required_key):
			push_error("案件テンプレートに %s がありません" % required_key)
			return false
	return true
