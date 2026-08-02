extends Node

signal state_changed
signal action_rejected(message: String)

var state := GameState.new()
var rng := RngService.new()
var _templates: Array[Dictionary] = []
var _resolver := TurnResolver.new()

func _ready() -> void:
	_templates = ContentService.load_project_templates()
	new_game()

func new_game() -> void:
	rng = RngService.new()
	state = GameState.new()
	state.employees = [
		EmployeeState.new({"id": "emp_001", "name": "佐藤 拓也", "role": GameConstants.ROLE_ENGINEER, "level": 3, "salary": 420000, "skills": {"web": 70, "mobile": 30, "infrastructure": 45}, "traits": ["fast_coder"]}),
		EmployeeState.new({"id": "emp_002", "name": "田中 美咲", "role": GameConstants.ROLE_ENGINEER, "level": 2, "salary": 360000, "skills": {"web": 55, "mobile": 45, "infrastructure": 25}, "traits": ["perfectionist"]}),
		EmployeeState.new({"id": "emp_003", "name": "鈴木 健", "role": GameConstants.ROLE_ENGINEER, "level": 2, "salary": 350000, "skills": {"web": 35, "mobile": 20, "infrastructure": 65}, "traits": ["firefighter"]}),
		EmployeeState.new({"id": "emp_004", "name": "高橋 玲奈", "role": GameConstants.ROLE_SALES, "level": 2, "salary": 340000, "skills": {"web": 0, "mobile": 0, "infrastructure": 0}, "traits": ["mood_maker"]})
	]
	_refresh_offers()
	state.log_entries = ["創業しました。案件を選び、エンジニアを配置してください。"]
	state_changed.emit()

func accept_project(project_id: String) -> void:
	var offer := _find_project(state.offers, project_id)
	if offer == null:
		_reject("案件候補が見つかりません。")
		return
	var project := ProjectState.from_dict(offer.to_dict())
	project.status = GameConstants.STATUS_ACCEPTED
	state.offers.erase(offer)
	state.projects.append(project)
	state.cash += project.upfront_payment
	state.total_revenue += project.upfront_payment
	state.log_entries.append("%s を受注。着手金 ¥%d を受領。" % [project.project_name, project.upfront_payment])
	state_changed.emit()

func assign_employee(project_id: String, employee_id: String) -> void:
	var project := _find_project(state.projects, project_id)
	var employee := _find_employee(employee_id)
	if project == null or employee == null:
		_reject("案件または社員が見つかりません。")
		return
	if not project.is_active():
		_reject("この案件には配置できません。")
		return
	if not employee.is_available():
		_reject("この社員は現在配置できません。")
		return
	employee.assigned_project_id = project.id
	project.assigned_employee_ids.append(employee.id)
	state.log_entries.append("%s を %s に配置しました。" % [employee.employee_name, project.project_name])
	state_changed.emit()

func advance_week() -> void:
	if state.is_game_over():
		_reject("ゲームは終了しています。新規ゲームを開始してください。")
		return
	_resolver.resolve_week(state)
	if (state.week - 1) % GameConstants.WEEKS_PER_MONTH == 0:
		_refresh_offers()
	SaveService.save_game(1, state, rng)
	state_changed.emit()

func save(slot: int = 1) -> void:
	var result := SaveService.save_game(slot, state, rng)
	if result != OK:
		_reject("セーブに失敗しました（エラー %d）。" % result)

func load(slot: int = 1) -> void:
	var payload := SaveService.load_game(slot)
	if payload.is_empty():
		_reject("有効なセーブデータがありません。")
		return
	state = GameState.from_dict(payload["state"])
	rng = RngService.new(int(payload.get("rng_seed", 0)))
	rng.restore_state(int(payload.get("rng_state", 0)))
	state_changed.emit()

func _refresh_offers() -> void:
	state.offers.clear()
	if _templates.is_empty():
		return
	var count := mini(3, _templates.size())
	var used: Array[int] = []
	for number in count:
		var index := rng.pick_index(_templates.size())
		while used.has(index):
			index = rng.pick_index(_templates.size())
		used.append(index)
		var template := _templates[index].duplicate(true)
		template["id"] = "project_%03d_%02d" % [state.week, number + 1]
		template["template_id"] = _templates[index]["id"]
		template["upfront_payment"] = roundi(float(template["reward"]) * float(template["upfront_ratio"]))
		state.offers.append(ProjectState.new(template))

func _find_project(projects: Array[ProjectState], project_id: String) -> ProjectState:
	for project in projects:
		if project.id == project_id:
			return project
	return null

func _find_employee(employee_id: String) -> EmployeeState:
	for employee in state.employees:
		if employee.id == employee_id:
			return employee
	return null

func _reject(message: String) -> void:
	action_rejected.emit(message)
