class_name GameState
extends RefCounted

var week := 1
var cash := GameConstants.INITIAL_CASH
var total_revenue := 0
var total_expense := 0
var reputation := 20
var technical_debt := 0.0
var employee_satisfaction := 70.0
var client_satisfaction := 50.0
var company_level := 1
var office_capacity := GameConstants.OFFICE_CAPACITY
var employees: Array[EmployeeState] = []
var projects: Array[ProjectState] = []
var offers: Array[ProjectState] = []
var log_entries: Array[String] = []
var game_over_reason := ""

func profit() -> int:
	return total_revenue - total_expense

func is_game_over() -> bool:
	return not game_over_reason.is_empty()

func to_dict() -> Dictionary:
	var employee_data: Array[Dictionary] = []
	var project_data: Array[Dictionary] = []
	var offer_data: Array[Dictionary] = []
	for employee in employees:
		employee_data.append(employee.to_dict())
	for project in projects:
		project_data.append(project.to_dict())
	for offer in offers:
		offer_data.append(offer.to_dict())
	return {
		"week": week, "cash": cash, "total_revenue": total_revenue,
		"total_expense": total_expense, "reputation": reputation,
		"technical_debt": technical_debt, "employee_satisfaction": employee_satisfaction,
		"client_satisfaction": client_satisfaction, "company_level": company_level,
		"office_capacity": office_capacity, "employees": employee_data, "projects": project_data,
		"offers": offer_data, "log_entries": log_entries, "game_over_reason": game_over_reason
	}

static func from_dict(values: Dictionary) -> GameState:
	var state := GameState.new()
	for key in ["week", "cash", "total_revenue", "total_expense", "reputation", "technical_debt", "employee_satisfaction", "client_satisfaction", "company_level", "office_capacity", "game_over_reason"]:
		if values.has(key):
			state.set(key, values[key])
	state.log_entries.assign(Array(values.get("log_entries", []), TYPE_STRING, "", null))
	for employee_data in values.get("employees", []):
		state.employees.append(EmployeeState.from_dict(employee_data))
	for project_data in values.get("projects", []):
		state.projects.append(ProjectState.from_dict(project_data))
	for offer_data in values.get("offers", []):
		state.offers.append(ProjectState.from_dict(offer_data))
	return state
