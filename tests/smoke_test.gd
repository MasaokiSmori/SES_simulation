extends SceneTree

const GameControllerScript = preload("res://scripts/services/game_controller.gd")

func _init() -> void:
	call_deferred("_run")

func _run() -> void:
	var controller = GameControllerScript.new()
	root.add_child(controller)
	await process_frame
	controller.new_game()
	if controller.state.offers.is_empty():
		_fail("案件候補が生成されませんでした")
		return
	var offer: ProjectState = controller.state.offers[0]
	var cash_before: int = controller.state.cash
	controller.accept_project(offer.id)
	if controller.state.offers.find(offer) != -1:
		_fail("受注した案件候補が残っています")
		return
	if controller.state.projects.is_empty():
		_fail("受注した案件が進行案件に移りませんでした")
		return
	if controller.state.cash <= cash_before:
		_fail("着手金が現金へ反映されませんでした")
		return
	var project: ProjectState = controller.state.projects[0]
	var employee: EmployeeState = controller.state.employees[0]
	controller.assign_employee(project.id, employee.id)
	if employee.assigned_project_id != project.id:
		_fail("社員を案件へ配置できませんでした")
		return
	var week_before: int = controller.state.week
	controller.advance_week()
	if controller.state.week != week_before + 1:
		_fail("週送りが実行されませんでした")
		return
	print("SMOKE TEST PASSED")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
