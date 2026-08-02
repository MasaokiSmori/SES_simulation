extends Control

var _summary_label: Label
var _message_label: Label
var _offers_box: VBoxContainer
var _projects_box: VBoxContainer
var _employees_box: VBoxContainer
var _log_box: VBoxContainer

func _ready() -> void:
	_set_background()
	_build_layout()
	GameController.state_changed.connect(_render)
	GameController.action_rejected.connect(_show_message)
	_render()

func _set_background() -> void:
	var style := StyleBoxFlat.new()
	style.bg_color = Color("182231")
	add_theme_stylebox_override("panel", style)

func _build_layout() -> void:
	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 20)
	margin.add_theme_constant_override("margin_top", 16)
	margin.add_theme_constant_override("margin_right", 20)
	margin.add_theme_constant_override("margin_bottom", 16)
	add_child(margin)

	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 10)
	margin.add_child(page)

	var title_row := HBoxContainer.new()
	page.add_child(title_row)
	var title := Label.new()
	title.text = "DEV COMPANY"
	title.add_theme_font_size_override("font_size", 26)
	title.add_theme_color_override("font_color", Color("f4c95d"))
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_row.add_child(title)
	var save_button := Button.new()
	save_button.text = "保存"
	save_button.pressed.connect(GameController.save)
	title_row.add_child(save_button)
	var reset_button := Button.new()
	reset_button.text = "新規ゲーム"
	reset_button.pressed.connect(GameController.new_game)
	title_row.add_child(reset_button)

	_summary_label = Label.new()
	_summary_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_summary_label.add_theme_font_size_override("font_size", 16)
	page.add_child(_summary_label)

	_message_label = Label.new()
	_message_label.add_theme_color_override("font_color", Color("ff9f9f"))
	page.add_child(_message_label)

	var columns := HBoxContainer.new()
	columns.size_flags_vertical = Control.SIZE_EXPAND_FILL
	columns.add_theme_constant_override("separation", 12)
	page.add_child(columns)

	var left := VBoxContainer.new()
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.size_flags_stretch_ratio = 1.15
	columns.add_child(left)
	_offers_box = _section(left, "案件候補")
	_projects_box = _section(left, "進行中案件")

	var center := VBoxContainer.new()
	center.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	center.size_flags_stretch_ratio = 1.0
	columns.add_child(center)
	_employees_box = _section(center, "社員")

	var right := VBoxContainer.new()
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right.size_flags_stretch_ratio = 0.85
	columns.add_child(right)
	_log_box = _section(right, "経営ログ")
	var advance_button := Button.new()
	advance_button.text = "次の週へ"
	advance_button.custom_minimum_size = Vector2(0, 46)
	advance_button.add_theme_font_size_override("font_size", 18)
	advance_button.pressed.connect(GameController.advance_week)
	right.add_child(advance_button)

func _section(parent: Control, title_text: String) -> VBoxContainer:
	var panel := PanelContainer.new()
	panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var style := StyleBoxFlat.new()
	style.bg_color = Color("223247")
	style.corner_radius_top_left = 6
	style.corner_radius_top_right = 6
	style.corner_radius_bottom_left = 6
	style.corner_radius_bottom_right = 6
	style.content_margin_left = 10
	style.content_margin_top = 8
	style.content_margin_right = 10
	style.content_margin_bottom = 8
	panel.add_theme_stylebox_override("panel", style)
	parent.add_child(panel)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	panel.add_child(box)
	var heading := Label.new()
	heading.text = title_text
	heading.add_theme_font_size_override("font_size", 18)
	heading.add_theme_color_override("font_color", Color("b8d8ff"))
	box.add_child(heading)
	return box

func _render() -> void:
	var state: GameState = GameController.state
	_summary_label.text = "第 %d 週  |  現金 ¥%s  |  売上 ¥%s  |  利益 ¥%s  |  評判 %d  |  技術的負債 %d  |  社員満足 %d" % [state.week, _money(state.cash), _money(state.total_revenue), _money(state.profit()), state.reputation, roundi(state.technical_debt), roundi(state.employee_satisfaction)]
	if state.is_game_over():
		_show_message(state.game_over_reason)
	else:
		_message_label.text = ""
	_clear_section(_offers_box)
	_clear_section(_projects_box)
	_clear_section(_employees_box)
	_clear_section(_log_box)
	_render_offers(state)
	_render_projects(state)
	_render_employees(state)
	_render_log(state)

func _clear_section(box: VBoxContainer) -> void:
	for child in box.get_children().slice(1):
		child.queue_free()

func _render_offers(state: GameState) -> void:
	if state.offers.is_empty():
		_add_text(_offers_box, "今週の案件候補はありません。")
	for project in state.offers:
		var card := VBoxContainer.new()
		card.add_theme_constant_override("separation", 3)
		_offers_box.add_child(card)
		_add_text(card, "%s\n¥%s / %d週 / 推奨%d人\nWeb %d  Infra %d" % [project.project_name, _money(project.reward), project.deadline_weeks, project.recommended_people, project.required_skills.get("web", 0), project.required_skills.get("infrastructure", 0)])
		var button := Button.new()
		button.text = "受注（着手金 ¥%s）" % _money(project.upfront_payment)
		button.pressed.connect(GameController.accept_project.bind(project.id))
		card.add_child(button)

func _render_projects(state: GameState) -> void:
	if state.projects.is_empty():
		_add_text(_projects_box, "受注済みの案件はありません。")
	for project in state.projects:
		var card := VBoxContainer.new()
		card.add_theme_constant_override("separation", 3)
		_projects_box.add_child(card)
		_add_text(card, "%s\n%s | 進捗 %d%% | 残り %d週 | 品質 %d | 負債 %d" % [project.project_name, project.status, project.progress_percent(), project.remaining_weeks, roundi(project.quality), roundi(project.technical_debt)])
		if project.is_active():
			for employee in state.employees:
				if employee.is_available() and employee.role in [GameConstants.ROLE_ENGINEER, GameConstants.ROLE_PM]:
					var assign_button := Button.new()
					assign_button.text = "%s を配置" % employee.employee_name
					assign_button.pressed.connect(GameController.assign_employee.bind(project.id, employee.id))
					card.add_child(assign_button)

func _render_employees(state: GameState) -> void:
	for employee in state.employees:
		var assignment := "待機"
		if not employee.assigned_project_id.is_empty():
			assignment = "案件稼働中"
		elif employee.rest_weeks > 0:
			assignment = "強制休暇"
		_add_text(_employees_box, "%s / %s Lv.%d\n疲労 %d  満足 %d  %s" % [employee.employee_name, employee.role, employee.level, employee.fatigue, employee.satisfaction, assignment])

func _render_log(state: GameState) -> void:
	var start := maxi(0, state.log_entries.size() - 11)
	for index in range(start, state.log_entries.size()):
		_add_text(_log_box, "• %s" % state.log_entries[index])

func _add_text(parent: Control, value: String) -> void:
	var label := Label.new()
	label.text = value
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_color_override("font_color", Color("e7eef7"))
	parent.add_child(label)

func _show_message(message: String) -> void:
	_message_label.text = message

func _money(value: int) -> String:
	return "%d" % value
