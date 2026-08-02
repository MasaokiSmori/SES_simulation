class_name RngService
extends RefCounted

var seed_value: int
var _rng := RandomNumberGenerator.new()

func _init(initial_seed: int = 0) -> void:
	seed_value = initial_seed if initial_seed != 0 else Time.get_unix_time_from_system()
	_rng.seed = seed_value

func randi_range(from: int, to: int) -> int:
	return _rng.randi_range(from, to)

func randf_range(from: float, to: float) -> float:
	return _rng.randf_range(from, to)

func pick_index(size: int) -> int:
	return -1 if size <= 0 else _rng.randi_range(0, size - 1)

func state() -> int:
	return _rng.state

func restore_state(value: int) -> void:
	_rng.state = value
