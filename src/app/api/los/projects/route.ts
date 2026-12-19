import { NextResponse } from "next/server";
import {
  addLoanApplicationProject,
  approveLoanApplicationProject,
  editLoanApplicationProject,
  listLoanApplicationProjects,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { z } from "zod";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const applicationId = Number(searchParams.get("application_id"));
    if (!Number.isFinite(applicationId) || applicationId <= 0) {
      return NextResponse.json(
        { success: false, message: "application_id is required", data: [] },
        { status: 422 },
      );
    }
    const projects = await listLoanApplicationProjects(applicationId, request.signal);
    return NextResponse.json({
      success: true,
      message: "Projects retrieved successfully",
      data: projects,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = (await request.json()) as Record<string, unknown>;
    const action = body.action;
    delete body.action;

    if (action === "approve") {
      if (!user.isActive || !user.isAdmin) return NextResponse.json({ success: false, message: "Forbidden", data: null }, { status: 403 });
      const parsed = z.object({ project_id: z.number().int().positive(), remarks: z.string().trim().min(1).max(500) }).strict().safeParse(body);
      if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid feasibility approval", errors: parsed.error.flatten(), data: null }, { status: 422 });
      const item = await approveLoanApplicationProject(parsed.data);
      return NextResponse.json({ success: true, data: item });
    }

    const revenuePresent = Object.prototype.hasOwnProperty.call(body, "expected_monthly_revenue");
    const expenditurePresent = Object.prototype.hasOwnProperty.call(body, "expected_monthly_expenditure");
    if (revenuePresent || expenditurePresent) {
      const amount = z.preprocess((value) => typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value, z.number().finite().nonnegative().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001));
      const parsed = z.object({ expected_monthly_revenue: amount.nullable(), expected_monthly_expenditure: amount.nullable() }).superRefine((value, ctx) => { if ((value.expected_monthly_revenue === null) !== (value.expected_monthly_expenditure === null)) ctx.addIssue({ code: "custom", message: "Revenue and expenditure must be supplied or cleared together" }); }).safeParse({ expected_monthly_revenue: body.expected_monthly_revenue, expected_monthly_expenditure: body.expected_monthly_expenditure });
      if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid project income", errors: parsed.error.flatten(), data: null }, { status: 422 });
      Object.assign(body, parsed.data);
    }

    if (action === "edit" || typeof body.project_id === "number") {
      const item = await editLoanApplicationProject(body as any);
      return NextResponse.json({
        success: true,
        message: "Project updated successfully",
        data: item,
      });
    }

    const item = await addLoanApplicationProject(body as any);
    return NextResponse.json(
      {
        success: true,
        message: "Project added successfully",
        data: item,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
