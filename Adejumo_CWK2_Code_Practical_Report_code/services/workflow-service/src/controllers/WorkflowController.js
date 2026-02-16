const { workflowService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");

/**
 * Workflow Controller
 * Handles workflow management requests
 */
class WorkflowController {
  /**
   * Transition image workflow state
   */
  transitionState = asyncHandler(async (req, res) => {
    const requestInfo = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const image = await workflowService.transitionState(
      req.params.id,
      req.body.newState,
      req.user,
      {
        ...req.body,
        ...requestInfo
      }
    );

    res.json({
      success: true,
      message: 'Workflow state transitioned successfully',
      data: {
        image: {
          imageId: image.imageId,
          status: image.status,
          workflowHistory: image.workflowHistory
        }
      }
    });
  });

  /**
   * Assign image to staff member
   */
  assignToStaff = asyncHandler(async (req, res) => {
    const image = await workflowService.assignToStaff(
      req.params.id,
      req.body.staffId,
      req.user
    );

    res.json({
      success: true,
      message: 'Image assigned successfully',
      data: {
        image: {
          imageId: image.imageId,
          assignedTo: image.assignedTo,
          assignedAt: image.assignedAt
        }
      }
    });
  });

  /**
   * Get pending tasks for staff member
   */
  getPendingTasks = asyncHandler(async (req, res) => {
    // Support both id and _id from JWT token
    const userId = req.user.id || req.user._id;
    const staffId = req.params.staffId || (userId ? userId.toString() : null);
    if (!staffId) {
      throw new Error('Staff ID is required');
    }
    const result = await workflowService.getPendingTasks(staffId, req.user);
    
    // Transform response to match frontend expectations
    res.json({
      success: true,
      data: {
        assigned: result.tasks.assigned,
        unassignedReview: result.tasks.unassignedReview,
        uploaded: result.tasks.uploaded,
        awaitingConfirmation: result.tasks.awaitingConfirmation,
        summary: result.summary,
        staffMember: result.staffMember
      }
    });
  });

  /**
   * Get workflow statistics
   */
  getWorkflowStatistics = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.patientId) filters.patientId = req.query.patientId;
    if (req.query.startDate || req.query.endDate) {
      filters.dateRange = {
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
    }

    const statistics = await workflowService.getWorkflowStatistics(filters, req.user);
    res.json({
      success: true,
      data: statistics
    });
  });

  /**
   * Get workflow history for image
   */
  getWorkflowHistory = asyncHandler(async (req, res) => {
    const history = await workflowService.getWorkflowHistory(
      req.params.id,
      req.user
    );
    res.json({
      success: true,
      data: history
    });
  });

  /**
   * Get list of medical staff for assignment
   */
  getStaffList = asyncHandler(async (req, res) => {
    const staff = await workflowService.getStaffListForAssignment(req.user);
    res.json({
      success: true,
      data: { staff }
    });
  });
}

module.exports = new WorkflowController();

