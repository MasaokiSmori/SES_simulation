class_name TurnResolver
extends RefCounted

func resolve_week(state: GameState) -> Array[String]:
	var report: Array[String] = []
	for project in state.projects:
		if project.is_active():
			_resolve_project(state, project, report)
	_resolve_employee_recovery(state)
	state.week += 1
	if state.week > GameConstants.TOTAL_WEEKS:
		state.game_over_reason = "3年間の経営を完走しました"
		report.append("3年間の経営を完走しました。リザルトを確認してください。")
	elif (state.week - 1) % GameConstants.WEEKS_PER_MONTH == 0:
		_resolve_month_end(state, report)
	state.log_entries.append_array(report)
	return report

func _resolve_project(state: GameState, project: ProjectState, report: Array[String]) -> void:
	var assigned := _assigned_employees(state, project)
	if assigned.is_empty():
		project.client_satisfaction = maxf(0.0, project.client_satisfaction - 5.0)
		report.append("%s は担当者不在で顧客満足が低下しました。" % project.project_name)
		return
	project.status = GameConstants.STATUS_DEVELOPMENT
	var engineers: Array[EmployeeState] = []
	var pm_level := 0
	for employee in assigned:
		if employee.role == GameConstants.ROLE_ENGINEER:
			engineers.append(employee)
		elif employee.role == GameConstants.ROLE_PM:
			pm_level = max(pm_level, employee.level)
	if engineers.is_empty():
		report.append("%s はエンジニア不在のため進捗しませんでした。" % project.project_name)
		return
	var base_progress := 0.0
	for engineer in engineers:
		var skill_fit := _skill_fit(engineer, project)
		var fatigue_modifier := clampf(1.0 - float(engineer.fatigue) / 200.0, 0.4, 1.0)
		var progress_multiplier := _trait_progress_multiplier(engineer, project, engineers.size())
		base_progress += engineer.level * 5.0 * skill_fit * fatigue_modifier * progress_multiplier
		_apply_employee_week(engineer, project)
	var team_modifier := clampf(0.70 + float(engineers.size()) / max(1, project.recommended_people) * 0.30, 0.70, 1.15)
	var pm_modifier := 1.0 + minf(pm_level * 0.03, 0.25)
	var policy_modifier := _policy_progress_modifier(project.policy)
	var overtime_modifier := _overtime_progress_modifier(project.overtime)
	var gain := base_progress * team_modifier * pm_modifier * policy_modifier * overtime_modifier
	project.progress = minf(project.required_work, project.progress + gain)
	_apply_project_week(project, pm_level > 0)
	project.remaining_weeks -= 1
	report.append("%s: 進捗 +%d（%d%%）" % [project.project_name, roundi(gain), project.progress_percent()])
	if project.progress >= project.required_work:
		_deliver_project(state, project, report)
	elif project.remaining_weeks <= 0:
		project.status = GameConstants.STATUS_AT_RISK
		project.client_satisfaction = maxf(0.0, project.client_satisfaction - 8.0)
		project.quality = maxf(0.0, project.quality - 4.0)
		var delay_cost := roundi(project.penalty * 0.15)
		_apply_expense(state, delay_cost)
		report.append("%s は納期遅延。追加費用 ¥%s。" % [project.project_name, _money(delay_cost)])

func _assigned_employees(state: GameState, project: ProjectState) -> Array[EmployeeState]:
	var result: Array[EmployeeState] = []
	for employee in state.employees:
		if employee.assigned_project_id == project.id:
			result.append(employee)
	return result

func _skill_fit(employee: EmployeeState, project: ProjectState) -> float:
	var total_weight := 0.0
	var weighted_skill := 0.0
	for skill in project.required_skills:
		var requirement := float(project.required_skills[skill])
		if requirement <= 0:
			continue
		total_weight += requirement
		weighted_skill += minf(float(employee.skills.get(skill, 0)), requirement) / requirement * requirement
	if total_weight <= 0:
		return 1.0
	return clampf(0.60 + weighted_skill / total_weight * 0.70, 0.60, 1.30)

func _trait_progress_multiplier(employee: EmployeeState, project: ProjectState, engineer_count: int) -> float:
	var modifier := 1.0
	if employee.traits.has("fast_coder"):
		modifier *= 1.20
	if employee.traits.has("perfectionist"):
		modifier *= 0.90
	if employee.traits.has("firefighter") and project.status == GameConstants.STATUS_AT_RISK:
		modifier *= 1.25
	if employee.traits.has("lone_wolf") and engineer_count == 1:
		modifier *= 1.15
	return modifier

func _apply_employee_week(employee: EmployeeState, project: ProjectState) -> void:
	var fatigue_delta := 3
	if project.overtime == GameConstants.OVERTIME_MODERATE:
		fatigue_delta = 10
	elif project.overtime == GameConstants.OVERTIME_DEATH_MARCH:
		fatigue_delta = 30
	if employee.traits.has("overtime_resistant") and fatigue_delta > 3:
		fatigue_delta = roundi(fatigue_delta * 0.7)
	employee.fatigue = mini(100, employee.fatigue + fatigue_delta)
	employee.experience += 4
	if employee.fatigue >= 85:
		employee.satisfaction = maxi(0, employee.satisfaction - 3)
	if employee.fatigue >= 100:
		employee.rest_weeks = 1
		employee.assigned_project_id = ""

func _apply_project_week(project: ProjectState, has_pm: bool) -> void:
	var quality_delta := 2.0
	var debt_delta := 1.0
	match project.policy:
		GameConstants.POLICY_SPEED:
			quality_delta -= 3.0
			debt_delta += 5.0
		GameConstants.POLICY_QUALITY:
			quality_delta += 5.0
			debt_delta -= 3.0
	match project.overtime:
		GameConstants.OVERTIME_MODERATE:
			quality_delta -= 1.0
			debt_delta += 1.0
		GameConstants.OVERTIME_DEATH_MARCH:
			quality_delta -= 5.0
			debt_delta += 4.0
	if has_pm:
		debt_delta *= 0.7
	project.quality = clampf(project.quality + quality_delta, 0.0, 100.0)
	project.technical_debt = clampf(project.technical_debt + debt_delta, 0.0, 100.0)

func _deliver_project(state: GameState, project: ProjectState, report: Array[String]) -> void:
	var overdue_weeks := maxi(0, -project.remaining_weeks)
	var score := project.quality - project.quality_requirement + project.client_satisfaction / 10.0 - project.technical_debt / 8.0 - overdue_weeks * 10.0
	var payout_rate := 1.0
	var reputation_delta := project.reputation_reward
	if score <= -15:
		project.status = GameConstants.STATUS_FAILED
		payout_rate = 0.0
		reputation_delta = -project.reputation_reward * 2
		_apply_expense(state, project.penalty)
		report.append("%s は失敗。違約金 ¥%s。" % [project.project_name, _money(project.penalty)])
	else:
		project.status = GameConstants.STATUS_COMPLETED
		if score < 0:
			payout_rate = 0.7
			reputation_delta = -project.reputation_reward
		elif score < 10:
			payout_rate = 0.9
			reputation_delta = roundi(project.reputation_reward / 2.0)
		var payout := roundi(project.reward * payout_rate)
		_apply_revenue(state, payout)
		report.append("%s を納品。売上 ¥%s。" % [project.project_name, _money(payout)])
	state.reputation = clampi(state.reputation + reputation_delta, 0, 100)
	for employee in _assigned_employees(state, project):
		employee.assigned_project_id = ""

func _resolve_employee_recovery(state: GameState) -> void:
	var total_satisfaction := 0.0
	for employee in state.employees:
		if employee.rest_weeks > 0:
			employee.rest_weeks -= 1
			employee.fatigue = maxi(0, employee.fatigue - 20)
		elif employee.assigned_project_id.is_empty():
			employee.fatigue = maxi(0, employee.fatigue - 8)
		total_satisfaction += employee.satisfaction
	state.employee_satisfaction = total_satisfaction / max(1, state.employees.size())

func _resolve_month_end(state: GameState, report: Array[String]) -> void:
	var salary_total := 0
	for employee in state.employees:
		salary_total += employee.salary
	var active_count := 0
	for project in state.projects:
		if project.is_active():
			active_count += 1
	var fixed_cost := salary_total + GameConstants.RENT_PER_MONTH + active_count * GameConstants.CLOUD_COST_PER_ACTIVE_PROJECT
	_apply_expense(state, fixed_cost)
	report.append("月末処理: 給与・固定費 ¥%s。" % _money(fixed_cost))
	if state.cash < 0:
		state.game_over_reason = "月末の支払いができず倒産しました"
		report.append(state.game_over_reason)

func _apply_revenue(state: GameState, amount: int) -> void:
	state.cash += amount
	state.total_revenue += amount

func _apply_expense(state: GameState, amount: int) -> void:
	state.cash -= amount
	state.total_expense += amount

func _policy_progress_modifier(policy: String) -> float:
	return {GameConstants.POLICY_SPEED: 1.20, GameConstants.POLICY_BALANCED: 1.0, GameConstants.POLICY_QUALITY: 0.85}.get(policy, 1.0)

func _overtime_progress_modifier(overtime: String) -> float:
	return {GameConstants.OVERTIME_NONE: 1.0, GameConstants.OVERTIME_MODERATE: 1.15, GameConstants.OVERTIME_DEATH_MARCH: 1.35}.get(overtime, 1.0)

func _money(amount: int) -> String:
	return "%d" % amount
