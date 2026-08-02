class_name SaveService
extends RefCounted

const SCHEMA_VERSION := 1
const SAVE_DIRECTORY := "user://saves"

static func save_game(slot: int, state: GameState, rng: RngService) -> Error:
	if slot < 1:
		return ERR_INVALID_PARAMETER
	var save_directory_path := ProjectSettings.globalize_path(SAVE_DIRECTORY)
	var directory_error := DirAccess.make_dir_recursive_absolute(save_directory_path)
	if directory_error != OK:
		return directory_error
	var payload := {
		"schema_version": SCHEMA_VERSION,
		"updated_at": Time.get_datetime_string_from_system(),
		"rng_seed": rng.seed_value,
		"rng_state": rng.state(),
		"state": state.to_dict()
	}
	var temporary_path := "%s/slot_%d.tmp" % [SAVE_DIRECTORY, slot]
	var target_path := "%s/slot_%d.json" % [SAVE_DIRECTORY, slot]
	var file := FileAccess.open(temporary_path, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_string(JSON.stringify(payload, "\t"))
	file.close()
	return DirAccess.rename_absolute(ProjectSettings.globalize_path(temporary_path), ProjectSettings.globalize_path(target_path))

static func load_game(slot: int) -> Dictionary:
	var path := "%s/slot_%d.json" % [SAVE_DIRECTORY, slot]
	if not FileAccess.file_exists(path):
		return {}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return {}
	var payload = JSON.parse_string(file.get_as_text())
	if not payload is Dictionary or payload.get("schema_version", -1) != SCHEMA_VERSION:
		return {}
	if not payload.has("state"):
		return {}
	return payload
